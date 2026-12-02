// The drawings of the printed sheet, as numbers and path strings.
//
// Security printing: a rosette, bands of interlaced waves, a grid for the
// words. Everything here is computed from fixed formulas and from what it
// is given: the address, a block height and, for its QR code during a
// print job, the viewing key. The 24 words never come here: they are
// handled in ./phrase.js.
import QRCode from "qrcode";

const TAU = Math.PI * 2;

// A closed curve r = fn(angle) around the origin, as an SVG path.
export function polarPath(fn, steps = 720) {
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * TAU;
    const r = fn(angle);
    d += (i ? "L" : "M") + (Math.cos(angle) * r).toFixed(3) + " " + (Math.sin(angle) * r).toFixed(3);
  }
  return d + "Z";
}

const family = (count, fn) =>
  Array.from({ length: count }, (_, k) => polarPath(fn((k * TAU) / count))).join(" ");

let rosetteCache = null;

// The seal: a rosette of 24 lobes, three rings and a ring of 24 dots, in a
// 62 by 62 box centred on the origin.
export function rosette() {
  if (rosetteCache) return rosetteCache;
  const paths = [
    { d: polarPath((a) => 29.7 + 0.85 * Math.cos(24 * a)), width: 0.9 },
    {
      d:
        family(10, (phase) => (a) => 24.6 + 3.3 * Math.sin(24 * a + phase)) +
        " " +
        family(6, (phase) => (a) => 24.6 + 1.6 * Math.sin(48 * a + phase)),
      width: 0.3,
    },
    { d: polarPath(() => 20.2), width: 0.75 },
    { d: family(8, (phase) => (a) => 16.1 + 2.7 * Math.sin(-12 * a + phase)), width: 0.3 },
    { d: polarPath(() => 12.4), width: 0.75 },
    { d: polarPath(() => 10.3), width: 1.5 },
  ];
  const dots = Array.from({ length: 24 }, (_, i) => {
    const angle = (TAU * i) / 24 - Math.PI / 2;
    return { cx: (8.4 * Math.cos(angle)).toFixed(2), cy: (8.4 * Math.sin(angle)).toFixed(2), r: 0.42 };
  });
  rosetteCache = { viewBox: "-31 -31 62 62", paths, dots };
  return rosetteCache;
}

// A band of `layers` waves that cross each other, from x0 to x1 around y.
export function waveBand(x0, x1, y, amplitude, wavelength, layers) {
  const paths = [];
  for (let j = 0; j < layers; j++) {
    const phase = (j / layers) * TAU;
    let d = "";
    for (let x = x0, i = 0; x <= x1 + 0.01; x += 0.5, i++) {
      const yy =
        y + amplitude * Math.sin((TAU * x) / wavelength + phase) * Math.cos((Math.PI * x) / (wavelength * 7));
      d += (i ? "L" : "M") + x.toFixed(2) + " " + yy.toFixed(3);
    }
    paths.push(d);
  }
  return paths;
}

// The bands of each panel, in the panel's 210 by 99 millimetre box.
export const PANEL_BANDS = {
  a: [
    { y: 7.2, amplitude: 1.1, wavelength: 5.2, layers: 6, width: 0.1, opacity: 0.8 },
    { y: 95.2, amplitude: 1.1, wavelength: 5.2, layers: 6, width: 0.1, opacity: 0.8 },
  ],
  b: [
    { y: 5.4, amplitude: 0.8, wavelength: 4, layers: 5, width: 0.09, opacity: 0.6 },
    { y: 94.4, amplitude: 0.8, wavelength: 4, layers: 5, width: 0.09, opacity: 0.6 },
  ],
  c: [{ y: 90.6, amplitude: 1.1, wavelength: 5.2, layers: 6, width: 0.1, opacity: 0.8 }],
};

const bandCache = {};

export function panelBands(panel) {
  if (!bandCache[panel]) {
    bandCache[panel] = PANEL_BANDS[panel].map((band) => ({
      ...band,
      paths: waveBand(8, 202, band.y, band.amplitude, band.wavelength, band.layers),
    }));
  }
  return bandCache[panel];
}

// The dark modules of a QR code, as "row,column" strings, with its size in
// modules. `level` is the error correction: "M" for the address, "L" for
// the long viewing key, where bigger modules matter more than redundancy.
export function qrModules(data, level = "M") {
  const { modules } = QRCode.create(String(data), { errorCorrectionLevel: level });
  const { size } = modules;
  const cells = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (modules.get(row, column)) cells.push(`${row},${column}`);
    }
  }
  return { size, cells };
}

// The three 7 by 7 finder patterns, by their top left module.
export function finderOrigins(size) {
  return [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
}

const isInFinder = (size, row, column) =>
  finderOrigins(size).some(([r, c]) => row >= r && row < r + 7 && column >= c && column < c + 7);

// A rectangle with round corners as one closed subpath, drawn clockwise.
function roundRect(x, y, width, height, radius) {
  const r = radius;
  return (
    `M${x + r} ${y}H${x + width - r}A${r} ${r} 0 0 1 ${x + width} ${y + r}` +
    `V${y + height - r}A${r} ${r} 0 0 1 ${x + width - r} ${y + height}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + height - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}

// A QR code as one SVG path, drawn smooth: the finder patterns are round
// squares, and the modules melt into each other. A corner of a module is
// round where both its neighbours on that corner are light, and the inside
// corner of an L of dark modules gets a small fillet. The centre of every
// module keeps its colour, which is where a reader looks. Fill it with the
// even-odd rule: the finder rings are a contour with a hole.
//
// Subpaths come in three kinds, so that a test can take the drawing apart:
// the 9 contours of the finders first; then one per dark module, drawn with
// H and V and starting on its top edge; then the fillets, drawn with L.
export function qrCode(data, level = "M") {
  const { size, cells } = qrModules(data, level);
  const darkSet = new Set(cells);
  const dark = (row, column) =>
    row >= 0 && column >= 0 && row < size && column < size && !isInFinder(size, row, column) && darkSet.has(`${row},${column}`);
  const R = 0.5;

  let d = "";
  for (const [row, column] of finderOrigins(size)) {
    d += roundRect(column, row, 7, 7, 2.2) + roundRect(column + 1, row + 1, 5, 5, 1.4) + roundRect(column + 2, row + 2, 3, 3, 1);
  }

  let fillets = "";
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (isInFinder(size, row, column)) continue;
      const up = dark(row - 1, column);
      const down = dark(row + 1, column);
      const left = dark(row, column - 1);
      const right = dark(row, column + 1);
      const x = column;
      const y = row;
      if (dark(row, column)) {
        const tl = !up && !left ? R : 0;
        const tr = !up && !right ? R : 0;
        const br = !down && !right ? R : 0;
        const bl = !down && !left ? R : 0;
        d += `M${x + tl} ${y}H${x + 1 - tr}`;
        if (tr) d += `A${R} ${R} 0 0 1 ${x + 1} ${y + tr}`;
        d += `V${y + 1 - br}`;
        if (br) d += `A${R} ${R} 0 0 1 ${x + 1 - br} ${y + 1}`;
        d += `H${x + bl}`;
        if (bl) d += `A${R} ${R} 0 0 1 ${x} ${y + 1 - bl}`;
        d += `V${y + tl}`;
        if (tl) d += `A${R} ${R} 0 0 1 ${x + tl} ${y}`;
        d += "Z";
      } else {
        // A light module in the inside corner of an L: both neighbours and
        // the module across the corner are dark.
        if (up && left && dark(row - 1, column - 1)) {
          fillets += `M${x} ${y}L${x + R} ${y}A${R} ${R} 0 0 0 ${x} ${y + R}Z`;
        }
        if (up && right && dark(row - 1, column + 1)) {
          fillets += `M${x + 1} ${y}L${x + 1} ${y + R}A${R} ${R} 0 0 0 ${x + 1 - R} ${y}Z`;
        }
        if (down && right && dark(row + 1, column + 1)) {
          fillets += `M${x + 1} ${y + 1}L${x + 1 - R} ${y + 1}A${R} ${R} 0 0 0 ${x + 1} ${y + 1 - R}Z`;
        }
        if (down && left && dark(row + 1, column - 1)) {
          fillets += `M${x} ${y + 1}L${x} ${y + 1 - R}A${R} ${R} 0 0 0 ${x + R} ${y + 1}Z`;
        }
      }
    }
  }
  return { size, cells, d: d + fillets };
}

// "u1abcdefgh..." in groups a person can follow with a finger.
export function groupAddress(address, groupSize = 8) {
  const text = String(address || "");
  const groups = [];
  for (let i = 0; i < text.length; i += groupSize) groups.push(text.slice(i, i + groupSize));
  return groups;
}

// The groups in lines of `perLine`, the way the sheet prints them: read
// line by line, left to right.
export function addressLines(address, perLine = 4) {
  const groups = groupAddress(address);
  const lines = [];
  for (let i = 0; i < groups.length; i += perLine) lines.push(groups.slice(i, i + perLine));
  return lines;
}

// 3572000 as "3 572 000": the same digits in every language, spaced so
// that copying it by hand goes right.
export function formatHeight(height) {
  const digits = String(Math.trunc(Number(height) || 0));
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}