import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');
const tokens = Object.fromEntries(
  [...css.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()])
);

// The palette as approved. A change here is a design decision, not a tweak.
const APPROVED = {
  '--bg': '#0F0E0C',
  '--surface': '#191815',
  '--raised': '#23211D',
  '--text': '#EDE6D6',
  '--muted': '#A8A294',
  '--gold': '#F4B728',
  '--gold-hi': '#F7C547',
  '--gold-lo': '#DDA213',
  '--on-gold': '#0F0E0C',
  '--danger': '#FF8589',
  '--ok': '#58D6A0',
  '--paper': '#FBF7EE',
  '--ink': '#1A1A1A',
  '--ink-2': '#5B6170',
  '--gold-paper': '#8A6100',
  '--g-line': '#8A6100',
  '--rule': '#DDD5C3',
  '--fold': '#B9AE96',
};

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(tokens[a]), luminance(tokens[b])].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('every colour is the approved one', () => {
  for (const [name, value] of Object.entries(APPROVED)) expect([name, tokens[name]]).toEqual([name, value]);
});

test('all variables live on :root and none is declared twice', () => {
  expect(css.match(/\{/g)).toHaveLength(1);
  expect(css).toMatch(/:root \{/);
  const names = [...css.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]);
  expect(new Set(names).size).toBe(names.length);
});

test('the dark is warm and not pure black', () => {
  expect(tokens['--bg']).not.toBe('#000000');
  const [r, , b] = [1, 3, 5].map((i) => parseInt(tokens['--bg'].slice(i, i + 2), 16));
  expect(r).toBeGreaterThan(b);
});

test('text is readable on its background, on screen and on paper', () => {
  // WCAG AA for body text is 4.5:1.
  expect(contrast('--text', '--bg')).toBeGreaterThan(7);
  expect(contrast('--muted', '--bg')).toBeGreaterThan(7);
  expect(contrast('--muted', '--surface')).toBeGreaterThan(4.5);
  expect(contrast('--on-gold', '--gold')).toBeGreaterThan(7);
  expect(contrast('--danger', '--bg')).toBeGreaterThan(4.5);
  expect(contrast('--ink', '--paper')).toBeGreaterThan(7);
  expect(contrast('--ink-2', '--paper')).toBeGreaterThan(4.5);
  expect(contrast('--gold-paper', '--paper')).toBeGreaterThan(4.5);
});

test('screen gold is never the gold for paper: it does not read on a light sheet', () => {
  expect(contrast('--gold', '--paper')).toBeLessThan(3);
  expect(tokens['--gold-paper']).not.toBe(tokens['--gold']);
});

test('the typefaces named are the ones the site serves, with a system fallback', () => {
  expect(tokens['--f-ui']).toMatch(/^"Sora", .*sans-serif$/);
  expect(tokens['--f-mono']).toMatch(/^"JetBrains Mono", .*monospace$/);
  const fonts = fs.readFileSync(path.join(__dirname, 'fonts.js'), 'utf8');
  expect(fonts).toMatch(/"Sora"/);
  expect(fonts).toMatch(/"JetBrains Mono"/);
});

test('nothing here is fetched from another site', () => {
  expect(css).not.toMatch(/url\(|@import|https?:/);
});
