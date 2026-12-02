import fs from 'fs';
import path from 'path';
import { ENTROPY_SIZE, browserEntropy, createCollector, pointOf, sampleOf } from './entropy';

const move = (x, y) => ({ type: 'mousemove', clientX: x, clientY: y });
const touch = (x, y) => ({ type: 'touchmove', touches: [{ clientX: x, clientY: y }] });

test('a sample is (x XOR y) mod 255, as the site has always computed it', () => {
  expect(sampleOf(300, 200)).toBe((300 ^ 200) % 255);
  expect(sampleOf(0, 0)).toBe(0);
  expect(sampleOf(1023, 0)).toBe(1023 % 255);
  for (const [x, y] of [[12, 900], [640, 480], [1279, 799]]) {
    const value = sampleOf(x, y);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(255);
  }
});

test('the position comes from the mouse, or from the first finger', () => {
  expect(pointOf(move(10, 20))).toEqual({ x: 10, y: 20 });
  expect(pointOf(touch(30, 40))).toEqual({ x: 30, y: 40 });
  expect(pointOf({ type: 'touchmove', touches: [] })).toBeNull();
  expect(pointOf({ type: 'keydown' })).toBeNull();
  expect(pointOf(undefined)).toBeNull();
});

test('three positions in four are kept, decided by the random source', () => {
  const answers = [0.9, 0.1, 0.26, 0.25];
  let call = 0;
  const collector = createCollector({ size: 8, random: () => answers[call++ % answers.length] });

  expect(collector.add(move(1, 2))).toBe(true); // 0.9
  expect(collector.add(move(3, 4))).toBe(false); // 0.1
  expect(collector.add(move(5, 6))).toBe(true); // 0.26
  expect(collector.add(move(7, 8))).toBe(false); // 0.25 is not above 0.25
  expect(Array.from(collector.take())).toEqual([sampleOf(1, 2), sampleOf(5, 6)]);
});

test('collects exactly 512 bytes, in the order the pointer moved, then stops', () => {
  const collector = createCollector({ random: () => 1 });
  const expected = [];
  for (let i = 0; i < ENTROPY_SIZE; i++) {
    expect(collector.isFull()).toBe(false);
    expect(collector.add(move(i * 3, i * 7 + 1))).toBe(true);
    expected.push(sampleOf(i * 3, i * 7 + 1));
  }
  expect(collector.isFull()).toBe(true);
  expect(collector.progress()).toBe(1);
  expect(collector.add(move(1, 1))).toBe(false);

  const bytes = collector.take();
  expect(bytes).toBeInstanceOf(Uint8Array);
  expect(bytes).toHaveLength(512);
  expect(Array.from(bytes)).toEqual(expected);
});

test('progress goes from nothing to all, by what was kept', () => {
  const collector = createCollector({ size: 4, random: () => 1 });
  expect(collector.progress()).toBe(0);
  collector.add(move(1, 1));
  expect(collector.progress()).toBe(0.25);
  collector.add({ type: 'keydown' });
  expect(collector.progress()).toBe(0.25);
});

test('taking the bytes empties the collector', () => {
  const collector = createCollector({ size: 2, random: () => 1 });
  collector.add(move(1, 2));
  collector.add(move(3, 4));
  expect(collector.take()).toHaveLength(2);
  expect(collector.take()).toHaveLength(0);
  expect(collector.isFull()).toBe(false);
});

test('"Generate now" takes 512 bytes from the secure random source', () => {
  let asked = 0;
  const source = {
    getRandomValues(array) {
      asked = array.length;
      array.fill(7);
      return array;
    },
  };
  const bytes = browserEntropy(ENTROPY_SIZE, source);
  expect(asked).toBe(512);
  expect(bytes).toHaveLength(512);
  expect(Array.from(bytes).every((byte) => byte === 7)).toBe(true);
});

test('without a secure random source nothing is returned: no wallet from nothing', () => {
  expect(() => browserEntropy(512, null)).toThrow(/secure random/);
  expect(() => browserEntropy(512, {})).toThrow(/secure random/);
});

test('the collection knows nothing of the wallet and stores nothing', () => {
  const source = fs.readFileSync(path.join(__dirname, 'entropy.js'), 'utf8');
  expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(|console\./);
  expect(source).not.toMatch(/\.seed|\.ufvk|generate_wallet/);
});
