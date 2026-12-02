import {
  CAMERA,
  COUNT,
  FORM_SECONDS,
  HALF_FOV_TAN,
  advance,
  burst,
  createScene,
  gathering,
  place,
  pointAt,
  toWorld,
  uniforms,
} from './scene';

const BOX = { left: 0, top: 0, width: 1600, height: 900 };

const placed = () => {
  const scene = createScene();
  place(scene, [1, 0], 0.9);
  return scene;
};

const run = (scene, seconds, still = false, from = 0) => {
  let formed = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (advance(scene, 1 / 60, from + t, still).formedNow) formed++;
  }
  return formed;
};

const spreadOf = (scene) => {
  const { balls, centre } = scene;
  return balls.reduce((sum, b) => sum + Math.hypot(b.p[0] - centre[0], b.p[1] - centre[1]), 0) / balls.length;
};

test('the screen maps onto the plane the shader looks at', () => {
  // The middle of the canvas is the axis of the camera.
  expect(toWorld(800, 450, BOX)).toEqual([0, -0]);
  // Its top edge is where a 45 degree field of view ends, at the distance of the camera.
  const [, top] = toWorld(800, 0, BOX);
  expect(top).toBeCloseTo(HALF_FOV_TAN * CAMERA, 10);
  // Up on the screen is up in the scene.
  expect(toWorld(800, 100, BOX)[1]).toBeGreaterThan(0);
});

test('the scene is the same on every load: nothing random goes into it', () => {
  const random = vi.spyOn(Math, 'random');
  const a = placed();
  const b = placed();
  run(a, 2);
  run(b, 2);
  expect(a.balls.map((ball) => ball.p)).toEqual(b.balls.map((ball) => ball.p));
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
});

test('the molecules start around the box they gather in', () => {
  const scene = placed();
  expect(scene.balls).toHaveLength(COUNT);
  for (const ball of scene.balls) {
    expect(Math.hypot(ball.p[0] - 1, ball.p[1])).toBeLessThanOrEqual(0.9);
  }
  // Placing again, after a resize, moves the centre and not the molecules.
  const before = scene.balls.map((ball) => [...ball.p]);
  place(scene, [0, 0], 0.5);
  expect(scene.balls.map((ball) => ball.p)).toEqual(before);
});

test('the pointer pushes the molecules away', () => {
  const scene = placed();
  run(scene, 3);
  const ball = scene.balls[0];
  const start = [...ball.p];
  // Just beside it, still.
  pointAt(scene, start[0] + 0.05, start[1], 10);
  run(scene, 0.4, false, 10);
  expect(Math.hypot(ball.p[0] - (start[0] + 0.05), ball.p[1] - start[1])).toBeGreaterThan(0.1);
});

test('a tap makes the molecules near it jump away', () => {
  const scene = placed();
  run(scene, 3);
  const near = scene.balls[2];
  pointAt(scene, near.p[0] - 0.05, near.p[1], 10);
  burst(scene);
  expect(Math.hypot(near.v[0], near.v[1])).toBeGreaterThan(1);
});

test('as the mix fills, the molecules gather into one lump', () => {
  expect(gathering(0)).toBe(0);
  expect(gathering(1)).toBe(1);
  const scene = placed();
  run(scene, 3);
  const loose = spreadOf(scene);
  scene.progress = 1;
  run(scene, 3, false, 3);
  expect(spreadOf(scene)).toBeLessThan(loose / 2);
});

test('the shield takes its time to form, and says so once', () => {
  const scene = placed();
  scene.forming = true;
  expect(run(scene, FORM_SECONDS * 0.5)).toBe(0);
  expect(scene.morph).toBeGreaterThan(0.4);
  expect(scene.morph).toBeLessThan(0.6);
  expect(run(scene, FORM_SECONDS)).toBe(1);
  expect(scene.morph).toBe(1);
  expect(scene.forming).toBe(false);
  // Once made, it never forms again.
  expect(run(scene, 2)).toBe(0);
});

test('with reduced motion the shield is made on the next frame, and nothing floats', () => {
  const scene = placed();
  run(scene, 4, true);
  // Settled, the loop can sleep.
  expect(advance(scene, 1 / 60, 5, true).moving).toBe(false);
  scene.forming = true;
  expect(advance(scene, 1 / 60, 5, true).formedNow).toBe(true);
  expect(scene.morph).toBe(1);
});

test('on a slow machine nothing floats on its own, and the shield still forms', () => {
  const scene = placed();
  run(scene, 4, false);
  for (let t = 0; t < 4; t += 1 / 60) advance(scene, 1 / 60, 4 + t, false, true);
  expect(advance(scene, 1 / 60, 9, false, true).moving).toBe(false);
  scene.forming = true;
  expect(advance(scene, 1 / 60, 9, false, true).formedNow).toBe(false);
  expect(scene.morph).toBeGreaterThan(0);
  expect(scene.morph).toBeLessThan(0.1);
});

test('the shader is given every molecule, and a bound around all of them', () => {
  const scene = placed();
  run(scene, 1);
  const frame = uniforms(scene);
  expect(frame.balls).toBeInstanceOf(Float32Array);
  expect(frame.balls).toHaveLength(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const [x, y, z, r] = frame.balls.slice(i * 4, i * 4 + 4);
    expect(r).toBeGreaterThan(0);
    const reach = Math.hypot(x - frame.bound[0], y - frame.bound[1]) + r + Math.abs(z);
    expect(reach).toBeLessThanOrEqual(frame.bound[3]);
  }
  expect(frame.morph).toBe(0);
  expect(frame.wobble).toBe(0);
});