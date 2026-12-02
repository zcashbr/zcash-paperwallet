import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ZCASH_MARK_FILL_RULE, ZCASH_MARK_PATH, ZCASH_MARK_VIEWBOX } from './zcashMark';

const read = (...parts) => fs.readFileSync(path.join(__dirname, ...parts));
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

// The media kit files, byte for byte. If one of these changes, someone
// edited an official logo.
const OFFICIAL = {
  'Brandmark-Yellow.svg': '5adf0bc86b508b554ebf094a4aab0cc63594c9fb83d46faa087b2e5375c09758',
  'Brandmark-Black.svg': '0ab8d49fde449c60651c52f1f5c4cf8552b52e9bdcabc748636af593b01f3914',
};

// The site's own logo ("the fold"), as approved.
const OWN = {
  'paper-wallet-symbol.svg': 'db669597a05e9bc4fd1daa61aadde93b2a26b3f21ea6e53f5a33b3232311fbea',
  'paper-wallet-lockup.svg': '02cdf23c7fe494307cab593ea5e6ceb693004d3e20ef2d5796e7c00c4eef3d03',
};

test('the official Zcash marks are the media kit files, unchanged', () => {
  for (const [file, hash] of Object.entries(OFFICIAL)) {
    expect([file, sha256(read('zcash-official', file))]).toEqual([file, hash]);
  }
  expect(fs.readdirSync(path.join(__dirname, 'zcash-official')).sort()).toEqual(Object.keys(OFFICIAL).sort());
});

test('the mark the site draws is the official path, not a redrawing', () => {
  for (const file of Object.keys(OFFICIAL)) {
    const svg = read('zcash-official', file).toString('utf8');
    const paths = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual([ZCASH_MARK_PATH]);
    expect(svg).toMatch(/fill-rule: evenodd/);
  }
  expect(ZCASH_MARK_FILL_RULE).toBe('evenodd');
});

test('the view box frames the disc exactly', () => {
  // The disc is centred on 540,540 with radius 270 in the official artboard.
  expect(ZCASH_MARK_VIEWBOX).toBe('270 270 540 540');
  expect(ZCASH_MARK_PATH.startsWith('m270,540c0-148.9,121.1-270,270-270s270,121.1,270,270')).toBe(true);
});

// On a black and white print the mark is black.
test('the sheet colours the mark with the yellow of the official file', () => {
  const svg = read('zcash-official', 'Brandmark-Yellow.svg').toString('utf8');
  const official = /fill:\s*(#[0-9a-f]{6})/i.exec(svg)[1].toUpperCase();
  const css = read('..', '..', 'sheet', 'Sheet.css').toString('utf8');
  const rule = /\.sheet \.seal \.zcash-mark \{[^}]*\}/.exec(css)[0];
  expect(official).toBe('#F4B728');
  expect(rule.toUpperCase()).toContain(`COLOR: ${official};`);
  expect(css).toMatch(/\.sheet\.mono-ink \.seal \.zcash-mark \{\s*color: #000;/);
});

test("the site's own logo files are the approved ones", () => {
  for (const [file, hash] of Object.entries(OWN)) expect([file, sha256(read(file))]).toEqual([file, hash]);
});

test("the site's own logo files work as images under the site's security policy", () => {
  for (const file of Object.keys(OWN)) {
    const svg = read(file).toString('utf8');
    // No inline style, no script, nothing fetched from anywhere.
    expect(svg).not.toMatch(/\sstyle=|<style|<script|\son[a-z]+=/i);
    expect(svg).not.toMatch(/(href|src)="(?!#)/i);
    expect(svg.replace(/xmlns(:[a-z]+)?="[^"]*"/g, '')).not.toMatch(/https?:/);
  }
});
