// The molecules of the generate step, as numbers: where each one is, how it
// moves, and when the shield is made. No drawing here (see shader.js) and
// nothing random: the scene is the same on every load, and nothing of the
// wallet's randomness ever reaches it. It only follows the pointer, which
// the page sees anyway.

export const COUNT = 9;
const RADII = [0.2, 0.17, 0.22, 0.16, 0.19, 0.18, 0.21, 0.15, 0.17];

// The camera of the shader: at z = CAMERA, looking down -z, with a field of
// view of 45 degrees. The plane z = 0 is the plane of the molecules.
export const CAMERA = 3.2;
export const HALF_FOV_TAN = Math.tan(Math.PI / 8);

// How long the molecules take to melt into the shield, in seconds.
export const FORM_SECONDS = 1.8;

export const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// How far the molecules have gathered: none at the start, all of them in
// one lump before the mix is full.
export const gathering = (progress) => smooth(0.12, 0.92, progress);

// A point of the screen, in CSS pixels, on the plane of the molecules.
export function toWorld(x, y, box) {
  const u = (2 * (x - box.left) - box.width) / box.height;
  const v = -(2 * (y - box.top) - box.height) / box.height;
  return [u * HALF_FOV_TAN * CAMERA, v * HALF_FOV_TAN * CAMERA];
}

export function createScene() {
  const balls = RADII.map((radius, index) => {
    const angle = (index / COUNT) * Math.PI * 2 + 0.4 * Math.sin(index * 7.1);
    const reach = 0.55 + (0.35 * ((index * 37) % 10)) / 10;
    return {
      radius,
      // Where it floats while the mix is empty, and where it ends up in the
      // lump, both around the centre and in units of the spread.
      home: [Math.cos(angle) * reach, Math.sin(angle) * reach * 0.92],
      lump: [Math.cos(angle * 2.3) * 0.12, Math.sin(angle * 1.7) * 0.12],
      phase: index * 1.7,
      p: [0, 0, 0],
      v: [0, 0, 0],
    };
  });
  return {
    balls,
    centre: [0, 0],
    spread: 1,
    placed: false,
    pointer: { x: 0, y: 0, vx: 0, vy: 0, on: false, at: 0 },
    progress: 0,
    // 0 while the molecules float, 1 once the shield is made.
    morph: 0,
    forming: false,
    tilt: [0, 0],
  };
}

// Where the molecules gather, from the box they are drawn around.
export function place(scene, centre, spread) {
  scene.centre = centre;
  scene.spread = Math.max(0.3, spread);
  if (!scene.placed) {
    for (const ball of scene.balls) {
      ball.p = [centre[0] + ball.home[0] * scene.spread, centre[1] + ball.home[1] * scene.spread, 0];
    }
    scene.placed = true;
  }
}

export function pointAt(scene, x, y, time) {
  const { pointer } = scene;
  const dt = Math.max(0.008, time - (pointer.at || time - 0.016));
  if (pointer.on) {
    pointer.vx = (x - pointer.x) / dt;
    pointer.vy = (y - pointer.y) / dt;
  }
  pointer.x = x;
  pointer.y = y;
  pointer.on = true;
  pointer.at = time;
}

// A tap or a click: the molecules near it jump away.
export function burst(scene) {
  const { pointer, spread } = scene;
  for (const ball of scene.balls) {
    const dx = ball.p[0] - pointer.x;
    const dy = ball.p[1] - pointer.y;
    const d = Math.hypot(dx, dy) + 0.05;
    const force = 2.2 * Math.exp(-(d * d) / (spread * spread * 0.4));
    ball.v[0] += (dx / d) * force;
    ball.v[1] += (dy / d) * force;
    ball.v[2] += force * 0.5;
  }
}

// Moves the scene on by dt seconds. `still` is reduced motion: nothing
// floats on its own and the shield is made at once. `calm` is a machine
// too slow to draw every frame: nothing floats on its own either, so that
// the loop sleeps between moves, but the shield still forms. Gives true
// while something moves.
export function advance(scene, dt, time, still, calm = false) {
  const { balls, centre, spread, pointer } = scene;
  const made = scene.morph >= 1;
  const g = scene.forming || made ? 1 : gathering(scene.progress);
  const drift = still || calm ? 0 : 1;
  let energy = 0;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    const tx = centre[0] + (b.home[0] * (1 - g) + b.lump[0] * g) * spread + drift * 0.05 * spread * Math.sin(time * 0.6 + b.phase);
    const ty = centre[1] + (b.home[1] * (1 - g) + b.lump[1] * g) * spread + drift * 0.05 * spread * Math.cos(time * 0.5 + b.phase * 1.3);
    const tz = drift * 0.12 * Math.sin(time * 0.4 + b.phase * 2.1) * (1 - g);
    const a = [(tx - b.p[0]) * 7 - b.v[0] * 3.4, (ty - b.p[1]) * 7 - b.v[1] * 3.4, (tz - b.p[2]) * 7 - b.v[2] * 3.4];
    // The pointer pushes the molecules away and drags them along.
    if (pointer.on && !made) {
      const dx = b.p[0] - pointer.x;
      const dy = b.p[1] - pointer.y;
      const d = Math.hypot(dx, dy) + 1e-3;
      const reach = spread * 0.34;
      const f = Math.exp(-(d * d) / (reach * reach));
      a[0] += (dx / d) * f * 16 * spread + pointer.vx * f * 4;
      a[1] += (dy / d) * f * 16 * spread + pointer.vy * f * 4;
    }
    // Two molecules that touch push each other off, less as they gather.
    for (let j = i + 1; j < balls.length; j++) {
      const c = balls[j];
      const dx = b.p[0] - c.p[0];
      const dy = b.p[1] - c.p[1];
      const d = Math.hypot(dx, dy) + 1e-3;
      const overlap = (b.radius + c.radius) * spread * (1.05 - 0.75 * g) - d;
      if (overlap > 0) {
        const k = overlap * 30 * (1 - 0.8 * g);
        a[0] += (dx / d) * k;
        a[1] += (dy / d) * k;
        c.v[0] -= (dx / d) * k * dt;
        c.v[1] -= (dy / d) * k * dt;
      }
    }
    for (let k = 0; k < 3; k++) {
      b.v[k] += a[k] * dt;
      b.p[k] += b.v[k] * dt;
    }
    energy += Math.abs(b.v[0]) + Math.abs(b.v[1]) + Math.abs(b.v[2]);
  }
  pointer.vx *= 0.85;
  pointer.vy *= 0.85;

  let formedNow = false;
  if (scene.forming) {
    scene.morph = still ? 1 : Math.min(1, scene.morph + dt / FORM_SECONDS);
    if (scene.morph >= 1) {
      scene.forming = false;
      formedNow = true;
    }
  }

  // Once made, the shield turns towards the pointer, or sways a little.
  const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x));
  const want = made
    ? pointer.on
      ? [clamp(((pointer.x - centre[0]) / spread) * 0.45, 0.5), clamp((-(pointer.y - centre[1]) / spread) * 0.35, 0.4)]
      : [0.18 * drift * Math.sin(time * 0.7), 0.08 * drift * Math.sin(time * 0.5)]
    : [0, 0];
  const ease = Math.min(1, dt * 4);
  scene.tilt[0] += (want[0] - scene.tilt[0]) * ease;
  scene.tilt[1] += (want[1] - scene.tilt[1]) * ease;
  const turning = Math.abs(want[0] - scene.tilt[0]) + Math.abs(want[1] - scene.tilt[1]) > 1e-3;

  return { moving: energy > 0.02 * balls.length || scene.forming || drift > 0 || turning, formedNow };
}

// What the shader is given for one frame.
export function uniforms(scene) {
  const { balls, centre, spread, morph, progress, forming } = scene;
  const grow = 1 + 0.25 * (forming || morph > 0 ? 1 : gathering(progress));
  const data = new Float32Array(balls.length * 4);
  let bound = spread * 0.8;
  balls.forEach((b, i) => {
    const radius = b.radius * spread * grow * (1 - 0.35 * morph);
    data.set([b.p[0], b.p[1], b.p[2], radius], i * 4);
    bound = Math.max(bound, Math.hypot(b.p[0] - centre[0], b.p[1] - centre[1]) + radius * 1.3 + Math.abs(b.p[2]));
  });
  const eased = morph * morph * (3 - 2 * morph);
  return {
    balls: data,
    morph: eased,
    wobble: Math.sin(Math.PI * eased),
    tilt: scene.tilt,
    shield: [centre[0], centre[1], spread * 1.05],
    bound: [centre[0], centre[1], 0, bound + 0.1],
  };
}