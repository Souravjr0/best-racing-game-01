// particles.js — tyre smoke, skid marks and sparks.
//
// Drift smoke and scrape sparks are short-lived particles; skid marks are
// persistent strokes laid down while a car drifts, fading slowly so a
// corner keeps the evidence of the cars that went through it.

export function createParticleSystem() {
  return { smoke: [], skids: [], sparks: [] };
}

export function spawnSmoke(sys, x, y, strength = 1) {
  if (sys.smoke.length > 220) sys.smoke.shift();
  sys.smoke.push({
    x: x + (Math.random() - 0.5) * 14,
    y: y + (Math.random() - 0.5) * 14,
    r: 6 + Math.random() * 6,
    life: 1,
    decay: 0.9 + Math.random() * 0.7,
    vx: (Math.random() - 0.5) * 24,
    vy: (Math.random() - 0.5) * 24,
    strength,
  });
}

export function spawnSparks(sys, x, y, angle) {
  for (let i = 0; i < 5; i++) {
    if (sys.sparks.length > 120) sys.sparks.shift();
    const a = angle + (Math.random() - 0.5) * 1.6;
    const speed = 120 + Math.random() * 160;
    sys.sparks.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 1,
      decay: 2.4 + Math.random() * 1.6,
    });
  }
}

// Lay a skid segment between a car's two rear wheels while it drifts.
export function laySkid(sys, x1, y1, x2, y2) {
  if (sys.skids.length > 600) sys.skids.splice(0, 40);
  sys.skids.push({ x1, y1, x2, y2, life: 1 });
}

export function stepParticles(sys, dt) {
  for (const p of sys.smoke) {
    p.life -= p.decay * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += 26 * dt;
  }
  sys.smoke = sys.smoke.filter((p) => p.life > 0);
  for (const p of sys.sparks) {
    p.life -= p.decay * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  sys.sparks = sys.sparks.filter((p) => p.life > 0);
  for (const s of sys.skids) s.life -= 0.03 * dt;
  sys.skids = sys.skids.filter((s) => s.life > 0.05);
}

export function clearParticles(sys) {
  sys.smoke.length = 0;
  sys.skids.length = 0;
  sys.sparks.length = 0;
}
