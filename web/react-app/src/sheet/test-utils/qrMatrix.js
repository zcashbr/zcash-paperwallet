// Two ways of reading a QR drawing back into "row,column" cells, for tests.

// The points a subpath goes through, without arc radii and flags.
function pointsOf(subpath) {
  const xs = [];
  const ys = [];
  for (const [, command, args] of subpath.matchAll(/([MHVALZ])([^MHVALZ]*)/g)) {
    const n = args.trim() ? args.trim().split(/[ ,]+/).map(Number) : [];
    if (command === 'M' || command === 'L') {
      xs.push(n[0]);
      ys.push(n[1]);
    } else if (command === 'H') {
      xs.push(n[0]);
    } else if (command === 'V') {
      ys.push(n[0]);
    } else if (command === 'A') {
      xs.push(n[5]);
      ys.push(n[6]);
    }
  }
  return { xs, ys };
}

const boxOf = (subpath) => {
  const { xs, ys } = pointsOf(subpath);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

// The sheet's own path, taken apart (see qrCode in ../geometry.js): the 9
// contours of the three finder patterns, then one subpath per dark module,
// then the fillets of inside corners. Gives the dark cells, finders
// included, and the corners where a fillet is drawn.
export function cellsOfSheetPath(d, size) {
  const subpaths = d.match(/M[^M]+/g) || [];
  if (subpaths.join('') !== d) throw new Error('the path does not start with a move');
  const cells = new Set();
  const fillets = [];
  const finders = [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
  finders.forEach(([row, column], index) => {
    const contours = subpaths.slice(index * 3, index * 3 + 3).map((sub) => boxOf(sub).join(' '));
    const expected = [0, 1, 2].map((inset) => [column + inset, row + inset, column + 7 - inset, row + 7 - inset].join(' '));
    if (contours.join('|') !== expected.join('|')) throw new Error(`finder ${index} is not where it belongs`);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const onRing = r === 0 || r === 6 || c === 0 || c === 6;
        const inCentre = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (onRing || inCentre) cells.add(`${row + r},${column + c}`);
      }
    }
  });
  for (const sub of subpaths.slice(9)) {
    const [x0, y0, x1, y1] = boxOf(sub);
    if (/[HV]/.test(sub) && !/L/.test(sub)) {
      // A module fills its own square, rounded or not, and no more.
      if (x1 - x0 !== 1 || y1 - y0 !== 1 || !Number.isInteger(x0) || !Number.isInteger(y0)) {
        throw new Error(`a module leaves its square: ${sub}`);
      }
      cells.add(`${y0},${x0}`);
    } else if (/L/.test(sub) && !/[HV]/.test(sub)) {
      // A fillet: the first point is the corner it fills.
      const { xs, ys } = pointsOf(sub);
      fillets.push({ x: xs[0], y: ys[0], box: [x0, y0, x1, y1] });
    } else {
      throw new Error(`the path holds something that is neither a module nor a fillet: ${sub}`);
    }
  }
  return { cells, fillets };
}

// The SVG the qrcode library renders itself: horizontal strokes, row by row.
// "M x y" starts a row at y = row + 0.5, "h n" draws n modules, "m dx 0"
// skips dx modules.
export function cellsOfLibrarySvg(svg) {
  const d = /stroke="[^"]*" d="([^"]+)"/.exec(svg)[1];
  const cells = new Set();
  let x = 0;
  let row = 0;
  for (const [, command, a, b] of d.matchAll(/([Mmh])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
    if (command === 'M') {
      x = Number(a);
      row = Number(b) - 0.5;
    } else if (command === 'm') {
      x += Number(a);
    } else {
      for (let i = 0; i < Number(a); i++) cells.add(`${row},${x + i}`);
      x += Number(a);
    }
  }
  return cells;
}

export const transposed = (cells) =>
  new Set([...cells].map((cell) => cell.split(',').reverse().join(',')));