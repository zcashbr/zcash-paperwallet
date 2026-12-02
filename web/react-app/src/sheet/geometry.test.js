import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { cellsOfLibrarySvg, cellsOfSheetPath, transposed } from './test-utils/qrMatrix';
import {
  PANEL_BANDS,
  addressLines,
  formatHeight,
  groupAddress,
  panelBands,
  polarPath,
  qrCode,
  qrModules,
  rosette,
  waveBand,
} from './geometry';

const REAL_ADDRESS =
  'u1c4hdrd30vk58pxhjjycnexps7jnqk4h0hk6r3kxvrpz8gllsdnlvm63vpaeuvek5ygnjxnq54df7xuxzce4jeq2kx0vx32g8a2f9mu6twkcf4nzey2ps93z75th2z6jm2etd2ynaky2kjmj60hstk094ufptx6efgpqfy4y9n0e2c5kfgezxh6akn5cd558800xy080u0jy6vvvw9yp';

const numbers = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number);

test('a polar path is closed and stays at the radius asked for', () => {
  const d = polarPath(() => 10, 360);
  expect(d.startsWith('M10.000 0.000')).toBe(true);
  expect(d.endsWith('Z')).toBe(true);
  const values = numbers(d);
  for (let i = 0; i < values.length; i += 2) {
    expect(Math.hypot(values[i], values[i + 1])).toBeCloseTo(10, 2);
  }
});

test('the rosette fits its box and has 24 lobes and 24 dots', () => {
  const { viewBox, paths, dots } = rosette();
  expect(viewBox).toBe('-31 -31 62 62');
  expect(dots).toHaveLength(24);
  for (const { d } of paths) {
    for (const value of numbers(d)) expect(Math.abs(value)).toBeLessThanOrEqual(31);
  }
  // The outer line swings 24 times between 28.85 and 30.55.
  const outer = numbers(paths[0].d);
  const radii = [];
  for (let i = 0; i < outer.length; i += 2) radii.push(Math.hypot(outer[i], outer[i + 1]));
  expect(Math.max(...radii)).toBeCloseTo(30.55, 1);
  expect(Math.min(...radii)).toBeCloseTo(28.85, 1);
  // One lobe each time the line crosses its mean radius going outward.
  let lobes = 0;
  for (let i = 1; i < radii.length; i++) if (radii[i - 1] < 29.7 && radii[i] >= 29.7) lobes++;
  expect(lobes).toBe(24);
});

test('the rosette is computed once', () => {
  expect(rosette()).toBe(rosette());
});

test('a wave band stays within its amplitude and its width', () => {
  const paths = waveBand(8, 202, 50, 1.1, 5.2, 6);
  expect(paths).toHaveLength(6);
  for (const d of paths) {
    const values = numbers(d);
    for (let i = 0; i < values.length; i += 2) {
      expect(values[i]).toBeGreaterThanOrEqual(8);
      expect(values[i]).toBeLessThanOrEqual(202);
      expect(Math.abs(values[i + 1] - 50)).toBeLessThanOrEqual(1.1001);
    }
  }
  // The layers are different curves, or they would print as one line.
  expect(new Set(paths).size).toBe(6);
});

test('no decoration comes closer than 7 mm to the edge of the sheet', () => {
  // Home printers cannot print there.
  for (const panel of Object.keys(PANEL_BANDS)) {
    for (const band of panelBands(panel)) {
      for (const d of band.paths) {
        const values = numbers(d);
        for (let i = 0; i < values.length; i += 2) {
          expect(values[i]).toBeGreaterThanOrEqual(7);
          expect(values[i]).toBeLessThanOrEqual(203);
        }
      }
    }
  }
  // Panel A is the top of the sheet and panel C the bottom.
  expect(Math.min(...PANEL_BANDS.a.map((b) => b.y - b.amplitude))).toBeGreaterThanOrEqual(6);
  expect(Math.max(...PANEL_BANDS.c.map((b) => b.y + b.amplitude))).toBeLessThanOrEqual(92);
});

// No QR reader runs here (the e2e tests read the printed codes back), so the
// drawing is taken apart and compared, module by module, with the SVG the
// qrcode library renders on its own for the same data.
test('the QR drawn is, module by module, the one the library renders itself', async () => {
  for (const [data, level] of [
    [REAL_ADDRESS, 'M'],
    [IRONWOOD_ADDRESS, 'M'],
    ['uview1' + 'q'.repeat(504), 'L'],
    ['short', 'M'],
  ]) {
    const { size, d, cells } = qrCode(data, level);
    const { cells: own } = cellsOfSheetPath(d, size);
    const svg = await QRCode.toString(data, { type: 'svg', margin: 0, errorCorrectionLevel: level });
    const reference = cellsOfLibrarySvg(svg);

    expect(svg).toContain(`viewBox="0 0 ${size} ${size}"`);
    expect(own.size).toBeGreaterThan(100);
    expect([...own].sort()).toEqual([...reference].sort());
    expect([...cells].sort()).toEqual([...reference].sort());
    expect(qrModules(data, level)).toEqual({ size, cells });
    // Rows and columns are not swapped: a real code is not its own mirror.
    expect([...transposed(own)].sort()).not.toEqual([...reference].sort());
  }
});

// The smooth drawing adds ink only in the inside corner of an L of three
// dark modules, at most a quarter of a light module, and never at its centre.
test('a fillet sits only in the inside corner of three dark modules', () => {
  const { size, d } = qrCode(IRONWOOD_ADDRESS, 'M');
  const { cells, fillets } = cellsOfSheetPath(d, size);
  const dark = (row, column) => cells.has(`${row},${column}`);
  expect(fillets.length).toBeGreaterThan(10);
  for (const { x, y, box } of fillets) {
    const [x0, y0, x1, y1] = box;
    expect(x1 - x0).toBe(0.5);
    expect(y1 - y0).toBe(0.5);
    // The light module the fillet is drawn in, and the corner it fills.
    const column = Math.floor(x0);
    const row = Math.floor(y0);
    expect(dark(row, column)).toBe(false);
    const dx = x === column ? -1 : 1;
    const dy = y === row ? -1 : 1;
    expect([dark(row + dy, column), dark(row, column + dx), dark(row + dy, column + dx)]).toEqual([true, true, true]);
  }
});

test('a module is round only on the corners where both neighbours are light', () => {
  const { size, d } = qrCode(IRONWOOD_ADDRESS, 'M');
  const { cells } = cellsOfSheetPath(d, size);
  const inFinder = (row, column) =>
    [[0, 0], [0, size - 7], [size - 7, 0]].some(([r, c]) => row >= r && row < r + 7 && column >= c && column < c + 7);
  const dark = (row, column) => cells.has(`${row},${column}`) && !inFinder(row, column);
  const modules = (d.match(/M[^M]+/g) || []).slice(9).filter((sub) => /V/.test(sub));
  let dots = 0;
  for (const sub of modules) {
    const [, x, y] = /^M([\d.]+) (\d+)/.exec(sub).map(Number);
    const row = y;
    const column = Math.floor(x);
    const light = (dr, dc) => !dark(row + dr, column + dc);
    const round = [
      light(-1, 0) && light(0, -1),
      light(-1, 0) && light(0, 1),
      light(1, 0) && light(0, 1),
      light(1, 0) && light(0, -1),
    ].filter(Boolean).length;
    expect((sub.match(/A/g) || []).length).toBe(round);
    if (round === 4) dots++;
  }
  // Alone on all four sides, a module is a dot.
  expect(dots).toBeGreaterThan(0);
});

test('different data and different correction levels give different codes', () => {
  expect(qrCode(REAL_ADDRESS, 'M').d).not.toBe(qrCode(REAL_ADDRESS.replace(/p$/, 'q'), 'M').d);
  expect(qrCode(REAL_ADDRESS, 'L').size).toBeLessThanOrEqual(qrCode(REAL_ADDRESS, 'M').size);
});

test('the QR of a real address and of a real size viewing key stay printable', () => {
  // 38 mm wide with a quiet zone of 2 modules each side: a module must
  // stay near half a millimetre to survive a home printer.
  const address = qrCode(REAL_ADDRESS, 'M');
  expect(38 / (address.size + 4)).toBeGreaterThan(0.5);
  const viewingKey = qrCode('uview1' + 'q'.repeat(504), 'L');
  expect(viewingKey.size).toBeLessThanOrEqual(81);
  expect(38 / (viewingKey.size + 4)).toBeGreaterThan(0.44);
});

test('an address is cut in groups of eight, losing nothing', () => {
  const groups = groupAddress(REAL_ADDRESS);
  expect(groups.join('')).toBe(REAL_ADDRESS);
  expect(groups).toHaveLength(27);
  expect(groups.slice(0, -1).every((g) => g.length === 8)).toBe(true);
  expect(groupAddress('')).toEqual([]);
  expect(groupAddress(undefined)).toEqual([]);
});

// What the site prints: the Orchard receiver alone (see get_ironwood_address).
const IRONWOOD_ADDRESS =
  'u14yht53hcrwp5rxut348ll74n0j7uznf9cwgw9wml58nkwvaxseyh5sydk37s3p4kh52jcgduy2dfaqejxuazrvnekt7qp0j48c4ds5yr';

test('an Ironwood address is cut in 14 groups: four lines of the sheet', () => {
  const groups = groupAddress(IRONWOOD_ADDRESS);
  expect(IRONWOOD_ADDRESS).toHaveLength(106);
  expect(groups.join('')).toBe(IRONWOOD_ADDRESS);
  expect(groups).toHaveLength(14);
  expect(groups.slice(0, -1).every((g) => g.length === 8)).toBe(true);
});

test('the address prints in lines of four groups, read line by line', () => {
  const lines = addressLines(IRONWOOD_ADDRESS);
  expect(lines.map((line) => line.length)).toEqual([4, 4, 4, 2]);
  expect(lines.flat()).toEqual(groupAddress(IRONWOOD_ADDRESS));
  expect(lines.flat().join('')).toBe(IRONWOOD_ADDRESS);
  expect(addressLines(REAL_ADDRESS)).toHaveLength(7);
  expect(addressLines('')).toEqual([]);
});

test('a block height is spaced in thousands, with the same digits', () => {
  expect(formatHeight(3607782)).toBe('3 607 782');
  expect(formatHeight(3607782).replace(/ /g, '')).toBe('3607782');
  expect(formatHeight(999)).toBe('999');
  expect(formatHeight(1000)).toBe('1 000');
  expect(formatHeight('3572000')).toBe('3 572 000');
  expect(formatHeight(undefined)).toBe('0');
});

test('the drawing code never touches the recovery phrase or the network', () => {
  const source = fs.readFileSync(path.join(__dirname, 'geometry.js'), 'utf8');
  expect(source).not.toMatch(/fetch\(|XMLHttpRequest|localStorage|sessionStorage|console\./);
  // The code, comments left out, has no name for the phrase: no function
  // here takes it.
  const code = source.replace(/\/\/.*$/gm, '');
  expect(code).not.toMatch(/seed|phrase|mnemonic|word/i);
});