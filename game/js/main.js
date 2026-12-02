// main.js — game loop, race states and the Neon Drift GP itself.
//
// States: MENU -> COUNTDOWN -> RACING -> RESULTS (with a championship
// mode that runs both tracks and totals the points). The loop runs the
// physics at a fixed 60 Hz step. Laps count only after the car crosses the
// start line having passed every checkpoint; positions come from total
// race distance. `?shot=` modes stage real game states for screenshots:
// start (grid + countdown), play (mid-race), drift (mid-drift in a
// hairpin) and results (after a fast-forwarded demo race).

import { TRACKS, CHECKPOINTS, wrapS } from './track.js';
import { createPlayerCar, stepPlayerCar, carWorld, speedKmh } from './car.js';
import { createRivals, stepRivalCar, rivalWorld } from './ai.js';
import { createRenderer, drawScene, cameraTarget } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import {
  createParticleSystem,
  spawnSmoke,
  spawnSparks,
  laySkid,
  stepParticles,
  clearParticles,
} from './particles.js';

const TOTAL_LAPS = 3;
const COUNTDOWN_SECONDS = 3;
const POINTS = [10, 8, 6, 4, 2, 1];

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer(canvas);
const input = createInput();
const audio = createAudio();
const hud = createHud();
input.attach();

const game = {
  state: 'menu',
  trackIndex: 0,
  mode: 'race',
  track: TRACKS[0],
  player: null,
  rivals: [],
  cars: [],
  particles: createParticleSystem(),
  camera: { x: 0, y: 0 },
  raceTime: 0,
  countdown: 0,
  lastCount: 4,
  playerPosition: 6,
  championship: null,
  raceOver: false,
  resultsShown: false,
  prevRear: null,
};

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ---- race setup ----------------------------------------------------------

function setupRace(trackIndex) {
  game.trackIndex = trackIndex;
  game.track = TRACKS[trackIndex];
  game.player = createPlayerCar(game.track);
  game.rivals = createRivals(game.track);
  game.cars = [game.player, ...game.rivals];
  // Grid: player last, rivals ahead in two columns behind the line.
  // Rows are 55 units apart so the cars (48 long) never overlap.
  const grid = [
    { s: -40, lateral: -32 }, { s: -40, lateral: 32 },
    { s: -95, lateral: -32 }, { s: -95, lateral: 32 },
    { s: -150, lateral: -32 }, { s: -150, lateral: 32 },
  ];
  game.rivals.forEach((r, i) => {
    r.s = wrapS(game.track, grid[i].s);
    r.lateral = grid[i].lateral;
  });
  game.player.s = wrapS(game.track, grid[5].s);
  game.player.lateral = grid[5].lateral;
  for (const car of game.cars) {
    car.totalProgress = 0;
    car.lap = 1;
    car.checkpoints = 0;
    car.finished = false;
    car.finishTime = 0;
    car.bestLapTime = 0;
    car.lastLapTime = 0;
    car.lapStartTime = 0;
  }
  clearParticles(game.particles);
  game.raceTime = 0;
  game.raceOver = false;
  game.resultsShown = false;
  game.prevRear = null;
  const start = carWorld(game.player, game.track);
  game.camera.x = start.x;
  game.camera.y = start.y;
}

function startCountdown() {
  game.state = 'countdown';
  game.countdown = COUNTDOWN_SECONDS;
  game.lastCount = COUNTDOWN_SECONDS + 1;
  hud.showRace();
  hud.setBanner(String(COUNTDOWN_SECONDS));
  audio.ensure();
}

// ---- lap and position logic ----------------------------------------------

function carProgress(car) {
  return (car.lap - 1) * game.track.length + car.s;
}

function updateLap(car, now) {
  // Checkpoints advance only when the car crosses them going forward, in
  // order — so a car sitting on the grid behind the line (s near the end
  // of the lap) does not collect them for free. A lap counts only after
  // the car crosses the start line having passed every checkpoint, so
  // reversing over the line cannot cheat.
  const L = game.track.length;
  const prev = car.prevS ?? car.s;
  for (let i = 0; i < CHECKPOINTS.length; i++) {
    const cpS = CHECKPOINTS[i] * L;
    if (car.checkpoints === i && prev < cpS && car.s >= cpS) {
      car.checkpoints = i + 1;
    }
  }
  if (car.s < 60 && prev > L - 60 && car.checkpoints === CHECKPOINTS.length) {
    const lapTime = now - car.lapStartTime;
    car.lastLapTime = lapTime;
    if (!car.bestLapTime || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    car.checkpoints = 0;
    car.lap += 1;
    car.lapStartTime = now;
    if (car.isPlayer) {
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = now;
      } else {
        audio.lapChime();
        hud.setBanner(car.lap === TOTAL_LAPS ? 'FINAL LAP' : `LAP ${car.lap}`, car.lap === TOTAL_LAPS ? 'make it count' : '');
        setTimeout(() => { if (game.state === 'racing') hud.setBanner(''); }, 1400);
      }
    } else if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = now;
    }
  }
  car.prevS = car.s;
}

function updatePositions() {
  const ordered = [...game.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  game.playerPosition = ordered.indexOf(game.player) + 1;
  return ordered;
}

// Soft car-to-car bumps: cars sharing ribbon space push apart laterally
// and trade a little speed, instead of passing through each other.
function resolveCarContact() {
  const cars = game.cars;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      let ds = a.s - b.s;
      const half = game.track.length / 2;
      if (ds > half) ds -= game.track.length;
      if (ds < -half) ds += game.track.length;
      const dl = a.lateral - b.lateral;
      if (Math.abs(ds) < 34 && Math.abs(dl) < 26) {
        const push = dl >= 0 ? 1 : -1;
        a.lateral += push * 14;
        b.lateral -= push * 14;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.97;
        b.speed = avg * 0.97;
        if ((a.isPlayer || b.isPlayer) && Math.abs(a.speed - b.speed) > 30) {
          audio.thud();
        }
      }
    }
  }
}

// ---- per-frame update ------------------------------------------------------

function update(dt) {
  const now = game.raceTime;
  if (game.state === 'countdown') {
    game.countdown -= dt;
    const n = Math.ceil(game.countdown);
    if (n !== game.lastCount && n > 0) {
      game.lastCount = n;
      hud.setBanner(String(n));
      audio.countdownBeep(false);
    }
    if (game.countdown <= 0) {
      game.state = 'racing';
      hud.setBanner('GO!', '3 laps · 6 cars');
      audio.countdownBeep(true);
      setTimeout(() => { if (game.state === 'racing') hud.setBanner(''); }, 900);
      for (const car of game.cars) car.lapStartTime = 0;
    }
    return;
  }
  if (game.state !== 'racing') return;

  game.raceTime += dt;
  const drive = input.drive();
  const events = stepPlayerCar(game.player, drive, game.track, dt, game.raceTime);
  handleCarEvents(game.player, events);
  for (const rival of game.rivals) {
    const re = stepRivalCar(rival, game.track, dt, game.player);
    handleCarEvents(rival, re);
  }
  for (const car of game.cars) {
    updateLap(car, game.raceTime);
    car.totalTime = game.raceTime;
    car.totalProgress = car.finished
      ? TOTAL_LAPS * game.track.length + (car.finishTime - car.lapStartTime)
      : carProgress(car);
  }
  resolveCarContact();
  updatePositions();
  stepParticles(game.particles, dt);
  audio.updateEngine(
    Math.abs(game.player.speed) / 430,
    game.player.drifting,
    true,
  );

  // Race end: the player finishes, or every car has finished.
  if (game.player.finished && !game.raceOver) {
    game.raceOver = true;
    // Let the remaining field settle for a moment, then show results.
    setTimeout(showResults, 1600);
  }
  if (game.state === 'racing' && input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    hud.hint.textContent = muted ? 'Sound off (M to unmute)' : 'Arrows / WASD to drive · M to mute';
  }
  if (game.state === 'racing' && input.wasPressed('KeyR')) {
    setupRace(game.trackIndex);
    startCountdown();
  }
  if (game.state === 'racing' && input.wasPressed('Escape')) {
    showMenu();
  }
}

function handleCarEvents(car, events) {
  const world = car.isPlayer ? carWorld(car, game.track) : rivalWorld(car, game.track);
  const rearX = world.x - Math.cos(world.angle) * 22;
  const rearY = world.y - Math.sin(world.angle) * 22;
  for (const e of events) {
    if (e.type === 'drift-smoke') {
      spawnSmoke(game.particles, rearX, rearY, car.isPlayer ? 1 : 0.7);
      if (car.isPlayer && game.prevRear) {
        laySkid(game.particles, game.prevRear.x, game.prevRear.y, rearX, rearY);
      }
    } else if (e.type === 'scrape') {
      spawnSparks(game.particles, world.x, world.y, world.angle);
    } else if (e.type === 'drift-start' && car.isPlayer) {
      audio.beep(300, 0.08, 'sine', 0.06);
    }
  }
  if (car.drifting && car.isPlayer) game.prevRear = { x: rearX, y: rearY };
  else if (car.isPlayer) game.prevRear = null;
}

// ---- results ---------------------------------------------------------------

function showResults() {
  if (game.resultsShown) return;
  game.resultsShown = true;
  game.state = 'results';
  const ordered = updatePositions();
  const winnerTime = ordered[0].finishTime || game.raceTime;
  const rows = ordered.map((car, i) => ({
    pos: i + 1,
    name: car.isPlayer ? 'YOU' : car.name,
    isPlayer: car.isPlayer,
    time: car.finished ? hud.formatTime(car.finishTime) : hud.formatTime(car.totalTime),
    gap: i === 0 ? '—' : `+${hud.formatTime((car.finishTime || game.raceTime) - winnerTime)}`,
  }));
  const title = game.mode === 'championship'
    ? `${game.track.name} — Race ${game.championship.race + 1} of 2`
    : `${game.track.name} — Results`;
  hud.showResults(title, rows);
  audio.updateEngine(0, false, false);

  if (game.mode === 'championship') {
    ordered.forEach((car, i) => {
      game.championship.points[car.name] =
        (game.championship.points[car.name] || 0) + POINTS[i];
    });
    game.championship.race += 1;
  }
}

function championshipStandings() {
  const entries = Object.entries(game.championship.points).sort((a, b) => b[1] - a[1]);
  return entries.map(([name, pts], i) => ({
    pos: i + 1,
    name: name === 'YOU' ? 'YOU' : name,
    isPlayer: name === 'YOU',
    time: `${pts} pts`,
    gap: i === 0 ? 'champion' : `-${entries[0][1] - pts}`,
  }));
}

// ---- menu ------------------------------------------------------------------

function showMenu() {
  game.state = 'menu';
  game.championship = null;
  audio.updateEngine(0, false, false);
  hud.showMenu();
  hud.buildMenu(TRACKS, game.trackIndex, game.mode,
    (i) => {
      game.trackIndex = i;
      hud.buildMenu(TRACKS, game.trackIndex, game.mode, selectTrack, selectMode);
    },
    (m) => {
      game.mode = m;
      hud.buildMenu(TRACKS, game.trackIndex, game.mode, selectTrack, selectMode);
    });
  hud.setBanner('');
}

function selectTrack(i) {
  game.trackIndex = i;
  hud.buildMenu(TRACKS, game.trackIndex, game.mode, selectTrack, selectMode);
}
function selectMode(m) {
  game.mode = m;
  hud.buildMenu(TRACKS, game.trackIndex, game.mode, selectTrack, selectMode);
}

function startRace() {
  audio.ensure();
  if (game.mode === 'championship') {
    game.championship = { race: 0, points: {} };
  }
  setupRace(game.trackIndex);
  startCountdown();
}

// Menu keyboard: arrows pick a track, Enter starts.
function menuKeys() {
  if (input.wasPressed('ArrowLeft') || input.wasPressed('KeyA')) {
    selectTrack((game.trackIndex + TRACKS.length - 1) % TRACKS.length);
  }
  if (input.wasPressed('ArrowRight') || input.wasPressed('KeyD')) {
    selectTrack((game.trackIndex + 1) % TRACKS.length);
  }
  if (input.wasPressed('Enter') || input.wasPressed('Space')) startRace();
  if (input.wasPressed('KeyC')) {
    selectMode(game.mode === 'race' ? 'championship' : 'race');
  }
}

// Results keyboard: Enter starts the next race (or the next championship
// round), Escape returns to the menu.
function resultsKeys() {
  if (input.wasPressed('Enter') || input.wasPressed('Space')) {
    if (game.mode === 'championship' && game.championship.race < 2) {
      const nextTrack = (game.trackIndex + 1) % TRACKS.length;
      setupRace(nextTrack);
      startCountdown();
    } else if (game.mode === 'championship') {
      hud.showResults('Championship Standings', championshipStandings());
      game.mode = 'race';
      game.championship = null;
    } else {
      setupRace(game.trackIndex);
      startCountdown();
    }
  }
  if (input.wasPressed('Escape')) showMenu();
}

// ---- screenshot staging ----------------------------------------------------
// ?shot=start|play|drift|results stages a real game state (the same code
// the player meets) so screenshots are true renders of the game.

function stageShot(shot) {
  const trackParam = Number(new URLSearchParams(location.search).get('track') || 0);
  const trackIndex = TRACKS[trackParam] ? trackParam : 0;
  setupRace(trackIndex);
  if (shot !== 'results') hud.showRace();
  if (shot === 'start') {
    game.state = 'countdown';
    game.countdown = 2.4;
    game.lastCount = 3;
    hud.setBanner('2');
  } else if (shot === 'play') {
    // Mid-race: lap 2, player 3rd, flat out on a straight with rivals near.
    game.state = 'racing';
    game.raceTime = 74.3;
    game.player.lap = 2;
    game.player.checkpoints = 1; // past the 25% marker of lap 2
    game.player.s = game.track.length * 0.42;
    game.player.lateral = -18;
    game.player.speed = 335;
    game.player.lapStartTime = 38.1;
    game.rivals[0].s = game.track.length * 0.42 + 150;
    game.rivals[0].lateral = 20;
    game.rivals[0].speed = 320;
    game.rivals[0].lap = 2;
    game.rivals[1].s = game.track.length * 0.42 + 60;
    game.rivals[1].lateral = -34;
    game.rivals[1].speed = 322;
    game.rivals[1].lap = 2;
    game.rivals[2].s = game.track.length * 0.42 - 90;
    game.rivals[2].lateral = 26;
    game.rivals[2].speed = 318;
    game.rivals[2].lap = 2;
    game.rivals[3].s = game.track.length * 0.42 - 210;
    game.rivals[3].lateral = -8;
    game.rivals[3].speed = 310;
    game.rivals[3].lap = 2;
    game.rivals[4].s = game.track.length * 0.42 + 260;
    game.rivals[4].lateral = -30;
    game.rivals[4].speed = 315;
    game.rivals[4].lap = 2;
    for (const car of game.cars) {
      car.totalProgress = carProgress(car);
      car.prevS = car.s;
    }
    updatePositions();
    hud.setBanner('');
  } else if (shot === 'drift') {
    // Mid-drift through the tightest hairpin, smoke already in the air.
    game.state = 'racing';
    game.raceTime = 51.8;
    // Find the sharpest corner and place the player just into it.
    let sharpest = 0;
    let sharpS = 0;
    for (let i = 0; i < game.track.points.length; i++) {
      const c = Math.abs(game.track.points[i].curvature);
      if (c > sharpest) { sharpest = c; sharpS = game.track.points[i].s; }
    }
    game.player.lap = 2;
    game.player.checkpoints = game.track.length * 0.75 < sharpS ? 3
      : game.track.length * 0.5 < sharpS ? 2
      : game.track.length * 0.25 < sharpS ? 1 : 0;
    game.player.s = sharpS;
    game.player.lateral = 24;
    game.player.speed = 268;
    game.player.slip = 0.38;
    game.player.drifting = true;
    game.player.lapStartTime = 22.4;
    const w = carWorld(game.player, game.track);
    for (let i = 0; i < 16; i++) {
      spawnSmoke(game.particles,
        w.x - Math.cos(w.angle) * (24 + i * 7) + (Math.random() - 0.5) * 20,
        w.y - Math.sin(w.angle) * (24 + i * 7) + (Math.random() - 0.5) * 20,
        0.9);
    }
    game.rivals[0].s = sharpS + 130;
    game.rivals[0].lateral = -20;
    game.rivals[0].speed = 240;
    game.rivals[0].lap = 2;
    game.rivals[1].s = sharpS - 160;
    game.rivals[1].lateral = 30;
    game.rivals[1].speed = 250;
    game.rivals[1].lap = 2;
    for (const car of game.cars) {
      car.totalProgress = carProgress(car);
      car.prevS = car.s;
    }
    updatePositions();
    hud.setBanner('DRIFT!', 'sliding through the hairpin');
  } else if (shot === 'results') {
    // A real race, fast-forwarded: every car drives itself for three laps
    // at 60 Hz steps, then the genuine results screen is shown.
    game.state = 'racing';
    const auto = { throttle: 1, brake: 0, steer: 0 };
    let simTime = 0;
    const step = 1 / 60;
    for (let i = 0; i < 60 * 240 && !game.player.finished; i++) {
      simTime += step;
      game.raceTime = simTime;
      stepPlayerCar(game.player, autoPilotInput(game.player, game.track), game.track, step, simTime);
      for (const rival of game.rivals) stepRivalCar(rival, game.track, step, game.player);
      for (const car of game.cars) {
        updateLap(car, simTime);
        car.totalTime = simTime;
        car.totalProgress = car.finished
          ? TOTAL_LAPS * game.track.length
          : carProgress(car);
      }
      updatePositions();
    }
    game.raceTime = simTime;
    game.raceOver = true;
    showResults();
  }
  window.__shotReady = true;
}

// Autopilot for the demo race: the same racing line the rivals use,
// steering the player car toward it and braking for corners.
function autoPilotInput(car, track) {
  const pts = track.points;
  const step = track.length / pts.length;
  const idx = Math.floor(wrapS(track, car.s + 150) / step) % pts.length;
  const curvature = Math.abs(pts[idx].curvature);
  const wantLateral = Math.sin(car.s / 320 + 1.1) * 18;
  const steer = Math.max(-1, Math.min(1, (wantLateral - car.lateral) / 30));
  const limit = curvature > 0.0004 ? Math.sqrt(52000 / curvature) : 430;
  return {
    throttle: car.speed < limit * 0.92 ? 1 : 0,
    brake: car.speed > limit ? 1 : 0,
    steer,
  };
}

// ---- main loop -------------------------------------------------------------

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game.state === 'menu') menuKeys();
  if (game.state === 'results') resultsKeys();
  if (game.state === 'countdown' || game.state === 'racing') {
    accumulator += dt;
    while (accumulator >= STEP) {
      update(STEP);
      accumulator -= STEP;
    }
  }
  // Render every frame, even on the menu (attract mode: the track behind
  // the menu, camera slowly orbiting the start line).
  if (game.state === 'menu') {
    if (!game.player) setupRace(game.trackIndex);
    const t = now / 1000;
    const start = carWorld(game.player, game.track);
    game.camera.x = start.x + Math.cos(t * 0.08) * 260;
    game.camera.y = start.y + Math.sin(t * 0.08) * 260;
  } else {
    const pw = carWorld(game.player, game.track);
    cameraTarget(pw, game.camera, dt);
  }
  drawScene(renderer, {
    track: game.track,
    cars: game.cars,
    player: game.player,
    particles: game.particles,
    camera: game.camera,
  });
  if (game.state === 'racing' || game.state === 'countdown') {
    hud.updateRace({
      player: game.player,
      cars: game.cars,
      track: game.track,
      raceTime: game.raceTime,
      totalLaps: TOTAL_LAPS,
      playerPosition: game.playerPosition,
    });
  }
  input.poll();
  requestAnimationFrame(frame);
}

// ---- boot ------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
} else {
  showMenu();
}
window.__game = game;
window.__shotReady = !!shot;
requestAnimationFrame(frame);
