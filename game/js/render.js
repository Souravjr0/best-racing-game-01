// render.js — track and car drawing, and the chase camera.
//
// Everything is drawn in code: no image assets. The camera follows the
// player without rotating, so the circuit's shape stays recognisable in a
// screenshot. The track is stroked from its centreline (border, asphalt,
// edge lines, dashed centre), corners get red/white curbs, the start line
// is a checkered band, and decor from the track definition is drawn at
// fixed ribbon positions.

import { HALF_WIDTH, TRACK_WIDTH, ribbonToWorld, sampleAt, wrapS } from './track.js';

const CAMERA_SCALE = 0.85;

export function createRenderer(canvas) {
  return { canvas, ctx: canvas.getContext('2d'), scale: CAMERA_SCALE };
}

// Camera centre in world coordinates: the player, eased toward its target
// so the frame does not jitter at speed.
export function cameraTarget(playerWorld, camera, dt) {
  const k = 1 - Math.pow(0.0015, dt);
  camera.x += (playerWorld.x - camera.x) * k;
  camera.y += (playerWorld.y - camera.y) * k;
}

export function drawScene(renderer, state) {
  const { ctx, canvas } = renderer;
  const { track, cars, player, particles, camera } = state;
  const w = canvas.width;
  const h = canvas.height;
  const scale = renderer.scale;
  const cx = w / 2 - camera.x * scale;
  const cy = h / 2 - camera.y * scale;

  drawBackdrop(ctx, w, h, camera, scale);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  drawDecorUnder(ctx, track);
  drawTrack(ctx, track);
  drawStartLine(ctx, track);
  drawSkids(ctx, particles);
  drawDecorOver(ctx, track);
  // Cars furthest from the camera's focus first is unnecessary here: draw
  // rivals first, the player last so it is never hidden.
  for (const car of cars) if (!car.isPlayer) drawCar(ctx, car, track);
  drawCar(ctx, player, track);
  drawParticles(ctx, particles);
  ctx.restore();
  drawSpeedVignette(ctx, w, h, player);
}

function drawBackdrop(ctx, w, h, camera, scale) {
  // Deep-space asphalt with a faint neon grid that scrolls with the camera.
  ctx.fillStyle = '#070712';
  ctx.fillRect(0, 0, w, h);
  const grid = 90 * scale;
  const ox = -((camera.x * scale) % grid);
  const oy = -((camera.y * scale) % grid);
  ctx.strokeStyle = 'rgba(56, 120, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox; x < w; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = oy; y < h; y += grid) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
}

function trackPath(ctx, track) {
  ctx.beginPath();
  const pts = track.points;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawTrack(ctx, track) {
  // Runoff border, then asphalt, then edge lines and a dashed centre line.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx, track);
  ctx.strokeStyle = '#3a2b4d';
  ctx.lineWidth = TRACK_WIDTH + 34;
  ctx.stroke();
  trackPath(ctx, track);
  ctx.strokeStyle = '#1d1d2e';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  trackPath(ctx, track);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Curbs on the tight corners: red/white blocks along both edges.
  drawCurbs(ctx, track);
}

function drawCurbs(ctx, track) {
  const pts = track.points;
  const step = track.length / pts.length;
  ctx.lineWidth = 10;
  for (let i = 0; i < pts.length; i += 2) {
    if (Math.abs(pts[i].curvature) < 0.0011) continue;
    const s = i * step;
    const p = sampleAt(track, s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const block = Math.floor(s / 34) % 2 === 0;
    ctx.strokeStyle = block ? '#ff2e4d' : '#f4f4f4';
    ctx.beginPath();
    ctx.moveTo(p.x + nx * (HALF_WIDTH + 4), p.y + ny * (HALF_WIDTH + 4));
    ctx.lineTo(p.x + nx * (HALF_WIDTH + 14), p.y + ny * (HALF_WIDTH + 14));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - nx * (HALF_WIDTH + 4), p.y - ny * (HALF_WIDTH + 4));
    ctx.lineTo(p.x - nx * (HALF_WIDTH + 14), p.y - ny * (HALF_WIDTH + 14));
    ctx.stroke();
  }
}

function drawStartLine(ctx, track) {
  // Checkered band across the asphalt at s = 0: the finish line that
  // means something — every lap is counted as the cars cross it.
  const p = sampleAt(track, 0);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const tx = Math.cos(p.angle);
  const ty = Math.sin(p.angle);
  const rows = 2;
  const cols = 10;
  const cellW = TRACK_WIDTH / cols;
  const cellH = 9;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dark = (r + c) % 2 === 0;
      ctx.fillStyle = dark ? '#111111' : '#ffffff';
      const lx = -HALF_WIDTH + c * cellW;
      const ly = -cellH + r * cellH;
      const x = p.x + nx * lx + tx * ly;
      const y = p.y + ny * lx + ty * ly;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.angle);
      ctx.fillRect(0, 0, cellW + 1, cellH + 1);
      ctx.restore();
    }
  }
}

function drawDecorUnder(ctx, track) {
  for (const d of track.decor) {
    const p = ribbonToWorld(track, wrapS(track, d.s * track.length), d.lateral);
    if (d.kind === 'trees') {
      ctx.fillStyle = '#0d2b1a';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(p.x + (i - 2) * 34, p.y + ((i % 2) - 0.5) * 40, 20, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawDecorOver(ctx, track) {
  for (const d of track.decor) {
    const p = ribbonToWorld(track, wrapS(track, d.s * track.length), d.lateral);
    if (d.kind === 'grandstand') {
      ctx.fillStyle = '#141428';
      ctx.strokeStyle = '#22e6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(p.x - 90, p.y - 34, 180, 68);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#22e6ff';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(p.x - 78 + i * 20, p.y - 22, 12, 10);
        ctx.fillRect(p.x - 78 + i * 20, p.y - 4, 12, 10);
      }
    } else if (d.kind === 'tyres') {
      ctx.fillStyle = '#0c0c14';
      ctx.strokeStyle = '#ff3d81';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(p.x + i * 26 - 26, p.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (d.kind === 'lights') {
      ctx.strokeStyle = '#3a3a55';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - 52);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 240, 160, 0.9)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 56, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 240, 160, 0.12)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 56, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSkids(ctx, particles) {
  ctx.strokeStyle = 'rgba(8, 8, 12, 0.55)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const s of particles.skids) {
    ctx.globalAlpha = Math.min(1, s.life);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawCar(ctx, car, track) {
  const p = ribbonToWorld(track, car.s, car.lateral);
  const angle = p.angle + car.slip;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  // Neon underglow so each car reads at a glance.
  ctx.fillStyle = car.color;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.ellipse(0, 0, 34, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Body: a low wedge with a spoiler, told apart by colour and number.
  ctx.fillStyle = car.color;
  ctx.strokeStyle = car.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, -9);
  ctx.lineTo(10, -13);
  ctx.lineTo(-16, -12);
  ctx.lineTo(-24, -8);
  ctx.lineTo(-24, 8);
  ctx.lineTo(-16, 12);
  ctx.lineTo(10, 13);
  ctx.lineTo(24, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cockpit and spoiler.
  ctx.fillStyle = '#0b0b16';
  ctx.beginPath();
  ctx.ellipse(2, 0, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.dark;
  ctx.fillRect(-26, -14, 5, 28);
  // Headlight beams.
  ctx.fillStyle = 'rgba(255, 244, 180, 0.35)';
  ctx.beginPath();
  ctx.moveTo(24, -7);
  ctx.lineTo(58, -16);
  ctx.lineTo(58, 16);
  ctx.lineTo(24, 7);
  ctx.closePath();
  ctx.fill();
  // Number on the roof, and a marker above the player's car.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 2, 0);
  ctx.restore();
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(p.x, p.y - 34);
    ctx.fillStyle = '#22e6ff';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-8, -4);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles.smoke) {
    ctx.fillStyle = `rgba(200, 200, 215, ${0.34 * p.life * p.strength})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of particles.sparks) {
    ctx.fillStyle = `rgba(255, 200, 80, ${Math.max(0, p.life)})`;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
}

function drawSpeedVignette(ctx, w, h, player) {
  // Speed streaks at the frame edges when the player is flat out.
  const ratio = Math.min(1, Math.max(0, (Math.abs(player.speed) - 260) / 170));
  if (ratio <= 0.02) return;
  ctx.strokeStyle = `rgba(160, 220, 255, ${0.28 * ratio})`;
  ctx.lineWidth = 2;
  const cx = w / 2;
  const cy = h / 2;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r0 = Math.min(w, h) * 0.42;
    const r1 = r0 + 26 + ratio * 40;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
}

// Minimap: the whole circuit, scaled into a small canvas, with a dot per
// car — the player in cyan, rivals in their own colours.
export function drawMinimap(canvas, track, cars) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of track.points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const scale = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxY - minY));
  const ox = (w - (maxX - minX) * scale) / 2 - minX * scale;
  const oy = (h - (maxY - minY) * scale) / 2 - minY * scale;
  ctx.strokeStyle = '#3a2b4d';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach((p, i) => {
    const x = p.x * scale + ox;
    const y = p.y * scale + oy;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#8f8fb0';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of cars) {
    const p = ribbonToWorld(track, car.s, car.lateral);
    ctx.fillStyle = car.isPlayer ? '#22e6ff' : car.color;
    ctx.beginPath();
    ctx.arc(p.x * scale + ox, p.y * scale + oy, car.isPlayer ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
