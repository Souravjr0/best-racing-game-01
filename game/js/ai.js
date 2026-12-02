// ai.js — rival cars and rubber-banding.
//
// Rivals drive the same ribbon physics as the player (see car.js) but their
// inputs come from a racing line: a target lateral offset that weaves
// through the corners and a target speed set by the curvature ahead, so
// they brake early for corners just like a good driver. Rubber-banding
// keeps the field close for a whole race: a rival far ahead of the player
// eases off, one far behind finds extra pace, so races stay alive instead
// of spreading out into a procession.

import {
  HALF_WIDTH,
  cornerSpeedLimit,
  isOffTrack,
  maxCurvatureAhead,
  ribbonToWorld,
  wrapS,
} from './track.js';
import { ACCEL, BRAKE, TOP_SPEED } from './car.js';

const RIVAL_NAMES = ['VEX', 'NOVA', 'ORBIT', 'PIXEL', 'COMET'];
const RIVAL_COLORS = [
  { color: '#ff3d81', dark: '#a3134d' },
  { color: '#ffb020', dark: '#a86a00' },
  { color: '#7CFC66', dark: '#2f9e2a' },
  { color: '#b678ff', dark: '#6a2fc0' },
  { color: '#ff5a3c', dark: '#a92a12' },
];

export function createRivals(track) {
  return RIVAL_NAMES.map((name, i) => ({
    isPlayer: false,
    name,
    color: RIVAL_COLORS[i].color,
    dark: RIVAL_COLORS[i].dark,
    number: i + 2,
    s: 0,
    lateral: 0,
    slip: 0,
    speed: 0,
    drifting: false,
    offTrack: false,
    lap: 1,
    checkpoints: 0,
    lapStartTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    totalTime: 0,
    finished: false,
    finishTime: 0,
    // Per-driver character: top pace, cornering bravery, racing line.
    skill: 0.9 + i * 0.015 + (i % 2) * 0.02,
    bravery: 0.92 + (i % 3) * 0.05,
    linePhase: (i * 1.7) % (Math.PI * 2),
    lineAmp: 26 + (i % 3) * 9,
    wobble: 0,
  }));
}

// How far along the track a rival wants to sit on its racing line.
function targetLateral(rival, track, s) {
  // Weave gently along the racing line so rivals do not all sit on the
  // same strip of asphalt.
  const weave = Math.sin(s / 320 + rival.linePhase) * rival.lineAmp * 0.4;
  return Math.max(-HALF_WIDTH + 22, Math.min(HALF_WIDTH - 22, weave));
}

// Rubber-band factor: rivals ahead of the player back off a touch, rivals
// behind gain a touch. Clamped small so it never looks like cheating.
export function rubberBandFactor(rival, player) {
  if (!player || player.finished) return 1;
  const gap = wrapGap(rival, player);
  if (gap > 500) return 0.94; // rival well ahead: ease off
  if (gap < -500) return 1.07; // rival well behind: catch up
  return 1;
}

// Signed gap along the track: positive when the rival is ahead.
function wrapGap(a, b) {
  return a.totalProgress - b.totalProgress;
}

export function stepRivalCar(rival, track, dt, player) {
  const events = [];
  const lookahead = 300;
  const ahead = maxCurvatureAhead(track, rival.s + rival.speed * 0.3, lookahead);
  const cornerLimit = cornerSpeedLimit(ahead) * rival.bravery;
  const band = rubberBandFactor(rival, player);
  const targetSpeed = Math.min(TOP_SPEED * rival.skill * band, cornerLimit);

  // Longitudinal control: accelerate toward the target speed, brake hard
  // when the corner ahead demands it.
  if (rival.speed < targetSpeed) {
    const pull = 1 - Math.max(0, rival.speed) / TOP_SPEED;
    rival.speed += ACCEL * pull * dt;
  } else {
    rival.speed -= BRAKE * 1.15 * dt;
    if (rival.speed < targetSpeed) rival.speed = targetSpeed;
  }
  rival.speed -= rival.speed * 0.12 * dt;
  if (rival.speed < 0) rival.speed = 0;

  // Lateral control: steer the slip angle toward the racing line.
  const want = targetLateral(rival, track, rival.s);
  const lateralError = want - rival.lateral;
  const steer = Math.max(-1, Math.min(1, lateralError / 26));
  const speedFactor = Math.min(1, rival.speed / 160);
  rival.slip += steer * 1.9 * speedFactor * dt;
  rival.slip -= rival.slip * 3.2 * dt;
  rival.slip = Math.max(-0.45, Math.min(0.45, rival.slip));
  rival.drifting = Math.abs(rival.slip) > 0.22 && rival.speed > 210;
  if (rival.drifting) events.push({ type: 'drift-smoke', car: rival });

  rival.s = wrapS(track, rival.s + rival.speed * Math.cos(rival.slip) * dt);
  rival.lateral += rival.speed * Math.sin(rival.slip) * dt;
  const edge = HALF_WIDTH + 40;
  if (rival.lateral > edge) { rival.lateral = edge; rival.slip *= 0.5; }
  if (rival.lateral < -edge) { rival.lateral = -edge; rival.slip *= 0.5; }
  rival.offTrack = isOffTrack(rival.lateral);
  return events;
}

export function rivalWorld(rival, track) {
  const p = ribbonToWorld(track, rival.s, rival.lateral);
  return { x: p.x, y: p.y, angle: p.angle + rival.slip };
}
