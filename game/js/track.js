// track.js — track definitions and the ribbon the cars race on.
//
// A track is a closed loop of control points. We sample it into a dense
// centreline with a Catmull-Rom spline, then every car lives in ribbon
// coordinates: `s` (distance along the centreline) plus `lateral` (offset
// from the centreline). That makes laps, checkpoints, off-track detection
// and the racing line cheap and robust, and it lets the renderer draw a
// recognisable circuit from one screenshot.

export const TRACK_WIDTH = 110;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Catmull-Rom interpolation between p1 and p2, with neighbours p0 and p3.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

// Sample a closed control-point loop into a dense centreline.
// Returns { points, length } where points[i] = { x, y, angle, curvature, s }.
function sampleCentreline(control, stepTarget = 7) {
  const n = control.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(4, Math.round(segLen / stepTarget));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      raw.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
      });
    }
  }
  // Cumulative distance, tangent angle and curvature per sample.
  let length = 0;
  const points = raw.map((p, i) => {
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const next = raw[(i + 1) % raw.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const angle = Math.atan2(dy, dx);
    if (i > 0) length += Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y);
    return { x: p.x, y: p.y, angle, curvature: 0, s: length };
  });
  // Close the loop length and fill curvature from the angle change.
  length += Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].y - raw[raw.length - 1].y);
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    let dAngle = next.angle - prev.angle;
    while (dAngle > Math.PI) dAngle -= 2 * Math.PI;
    while (dAngle < -Math.PI) dAngle += 2 * Math.PI;
    const ds = Math.max(1, next.s - prev.s || length / points.length);
    points[i].curvature = dAngle / ds;
  }
  return { points, length };
}

// Two original circuits. Coordinates are world units; y grows downwards.
const TRACK_DEFS = [
  {
    name: 'Neon Loop',
    subtitle: 'Fast sweepers, one late hairpin',
    parTime: 30,
    control: [
      { x: 0, y: -620 }, { x: 420, y: -640 }, { x: 780, y: -520 },
      { x: 900, y: -220 }, { x: 760, y: 60 }, { x: 820, y: 380 },
      { x: 560, y: 620 }, { x: 180, y: 600 }, { x: -120, y: 640 },
      { x: -420, y: 480 }, { x: -640, y: 220 }, { x: -760, y: -120 },
      { x: -620, y: -420 }, { x: -300, y: -560 },
    ],
    decor: [
      { s: 0.06, lateral: -150, kind: 'grandstand' },
      { s: 0.22, lateral: 170, kind: 'tyres' },
      { s: 0.38, lateral: -160, kind: 'lights' },
      { s: 0.52, lateral: 180, kind: 'grandstand' },
      { s: 0.68, lateral: -170, kind: 'trees' },
      { s: 0.84, lateral: 160, kind: 'tyres' },
    ],
  },
  {
    name: 'Harbour Hairpins',
    subtitle: 'Tight S-curves and two hairpins',
    parTime: 36,
    control: [
      { x: 0, y: -520 }, { x: 380, y: -560 }, { x: 640, y: -380 },
      { x: 520, y: -80 }, { x: 760, y: 140 }, { x: 620, y: 420 },
      { x: 300, y: 560 }, { x: -40, y: 380 }, { x: -320, y: 520 },
      { x: -620, y: 300 }, { x: -480, y: -40 }, { x: -720, y: -300 },
      { x: -420, y: -520 },
    ],
    decor: [
      { s: 0.10, lateral: 165, kind: 'tyres' },
      { s: 0.27, lateral: -165, kind: 'lights' },
      { s: 0.45, lateral: 175, kind: 'grandstand' },
      { s: 0.60, lateral: -175, kind: 'trees' },
      { s: 0.78, lateral: 165, kind: 'tyres' },
      { s: 0.92, lateral: -160, kind: 'lights' },
    ],
  },
];

export const TRACKS = TRACK_DEFS.map((def) => {
  // Scale the circuits up so a lap takes ~30 s at racing speed instead
  // of ~16 s: a three-lap race should last over a minute.
  const scaled = def.control.map((p) => ({ x: p.x * 1.6, y: p.y * 1.6 }));
  const { points, length } = sampleCentreline(scaled);
  return { ...def, points, length };
});

// Wrap a distance into [0, length).
export function wrapS(track, s) {
  let v = s % track.length;
  if (v < 0) v += track.length;
  return v;
}

// Centreline sample at distance s (interpolated between dense samples).
export function sampleAt(track, s) {
  const pts = track.points;
  const wrapped = wrapS(track, s);
  const step = track.length / pts.length;
  const f = wrapped / step;
  const i0 = Math.floor(f) % pts.length;
  const i1 = (i0 + 1) % pts.length;
  const t = f - Math.floor(f);
  const a = pts[i0];
  const b = pts[i1];
  let dAngle = b.angle - a.angle;
  while (dAngle > Math.PI) dAngle -= 2 * Math.PI;
  while (dAngle < -Math.PI) dAngle += 2 * Math.PI;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + dAngle * t,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    s: wrapped,
  };
}

// World position of ribbon coordinates (s, lateral). The normal points to
// the left of the direction of travel; lateral is positive to the left.
export function ribbonToWorld(track, s, lateral) {
  const p = sampleAt(track, s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle };
}

// Largest |curvature| in the next `ahead` units — the corner the driver is
// about to meet. Braking early is rewarded because corner speed falls as
// curvature rises (see car.js).
export function maxCurvatureAhead(track, s, ahead) {
  let worst = 0;
  const steps = Math.max(2, Math.round(ahead / 25));
  for (let i = 0; i <= steps; i++) {
    const c = Math.abs(sampleAt(track, s + (ahead * i) / steps).curvature);
    if (c > worst) worst = c;
  }
  return worst;
}

// Corner speed limit from the grip model: v = sqrt(grip / curvature).
// Straight (curvature ~ 0) has no limit; a hairpin does.
export function cornerSpeedLimit(curvature, grip = 52000) {
  if (curvature < 0.0004) return Infinity;
  return Math.sqrt(grip / curvature);
}

// Is a ribbon position off the asphalt?
export function isOffTrack(lateral) {
  return Math.abs(lateral) > HALF_WIDTH;
}

// Checkpoint fractions of a lap. A lap counts only after the car has
// passed each checkpoint, so cutting the start line backwards cannot cheat.
export const CHECKPOINTS = [0.25, 0.5, 0.75];
