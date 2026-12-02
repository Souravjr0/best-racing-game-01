// car.js — player car physics: acceleration, braking and drift.
//
// The car lives in ribbon coordinates (see track.js): `s` along the
// centreline, `lateral` across it, and `slip` — the angle between the car's
// nose and the direction of travel. Steering hard at speed grows the slip
// angle, the car slides sideways, scrubs speed and lays down smoke: a
// drift. Grip pulls the slip back to the racing line. Corners reward
// braking early because the corner speed limit (track.js) is set by the
// curvature ahead — carry too much speed in and the car runs wide.

import {
  HALF_WIDTH,
  cornerSpeedLimit,
  isOffTrack,
  maxCurvatureAhead,
  ribbonToWorld,
  wrapS,
} from './track.js';

export const TOP_SPEED = 430; // world units per second (~230 km/h on the HUD)
export const ACCEL = 300;
export const BRAKE = 520;
export const REVERSE_TOP = 120;

export function createPlayerCar(track) {
  return {
    isPlayer: true,
    name: 'YOU',
    color: '#22e6ff',
    dark: '#0a7fa8',
    number: 7,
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
    spin: 0,
  };
}

// One physics step. `input` is { throttle, brake, steer } with steer in
// [-1, 1]. Returns events the main loop turns into sound and particles.
export function stepPlayerCar(car, input, track, dt, now) {
  const events = [];
  const ahead = maxCurvatureAhead(track, car.s + car.speed * 0.35, 260);
  const cornerLimit = cornerSpeedLimit(ahead);
  const off = isOffTrack(car.lateral);
  car.offTrack = off;

  // --- longitudinal: throttle, brake, drag, grip-limited cornering -------
  const surfaceGrip = off ? 0.45 : 1.0;
  if (input.throttle > 0) {
    // Engine pulls less as the car nears its top speed, and much less
    // off the asphalt.
    const pull = 1 - Math.max(0, car.speed) / TOP_SPEED;
    car.speed += ACCEL * pull * surfaceGrip * input.throttle * dt;
  }
  if (input.brake > 0) {
    if (car.speed > 5) car.speed -= BRAKE * input.brake * dt;
    else car.speed -= ACCEL * 0.5 * input.brake * dt; // reverse
  }
  // Rolling drag and, off track, gravel drag.
  car.speed -= car.speed * (off ? 0.9 : 0.12) * dt;
  if (car.speed < -REVERSE_TOP) car.speed = -REVERSE_TOP;

  // Carrying too much speed into a corner scrubs it away and pushes the
  // car wide: this is what makes braking early faster than braking late.
  if (car.speed > cornerLimit) {
    const excess = car.speed - cornerLimit;
    car.speed -= excess * 1.6 * dt;
    car.lateral += Math.sign(car.slip || 1) * excess * 0.55 * dt;
    if (excess > 40 && !car.drifting) events.push({ type: 'scrub' });
  }

  // --- steering and drift -------------------------------------------------
  const speedFactor = Math.min(1, Math.abs(car.speed) / 160);
  const steerAuthority = 2.1 * speedFactor * (car.speed >= 0 ? 1 : -1);
  const wantDrift = Math.abs(input.steer) > 0.75 && Math.abs(car.speed) > 200;
  const driftTarget = wantDrift ? input.steer * 0.42 : 0;
  const slipRate = wantDrift ? 3.2 : 5.5;
  car.slip += (driftTarget - car.slip) * Math.min(1, slipRate * dt);
  // Steering rotates the slip angle; grip eases it back to the line.
  car.slip += input.steer * steerAuthority * 0.55 * dt * (wantDrift ? 0.5 : 1);
  car.slip -= car.slip * (off ? 1.4 : 3.4) * dt * (wantDrift ? 0.35 : 1);
  car.slip = Math.max(-0.6, Math.min(0.6, car.slip));

  const wasDrifting = car.drifting;
  car.drifting = wantDrift && Math.abs(car.slip) > 0.16;
  if (car.drifting && !wasDrifting) events.push({ type: 'drift-start' });
  if (car.drifting) {
    // A drift bleeds speed but lets the car rotate through the corner.
    car.speed -= car.speed * 0.22 * dt;
    events.push({ type: 'drift-smoke' });
  }

  // --- move along the ribbon ----------------------------------------------
  const forward = Math.cos(car.slip);
  car.s = wrapS(track, car.s + car.speed * forward * dt);
  car.lateral += car.speed * Math.sin(car.slip) * dt;
  // Soft wall: the ribbon edge pushes back instead of stopping the car.
  const edge = HALF_WIDTH + 46;
  if (car.lateral > edge) {
    car.lateral = edge;
    car.slip *= 0.4;
    car.speed *= 1 - 1.8 * dt;
    events.push({ type: 'scrape' });
  } else if (car.lateral < -edge) {
    car.lateral = -edge;
    car.slip *= 0.4;
    car.speed *= 1 - 1.8 * dt;
    events.push({ type: 'scrape' });
  }

  car.totalTime = now;
  return events;
}

// World position and heading for the renderer.
export function carWorld(car, track) {
  const p = ribbonToWorld(track, car.s, car.lateral);
  return { x: p.x, y: p.y, angle: p.angle + car.slip };
}

// Speed for the HUD, in km/h.
export function speedKmh(car) {
  return Math.max(0, Math.round(Math.abs(car.speed) * 0.55));
}
