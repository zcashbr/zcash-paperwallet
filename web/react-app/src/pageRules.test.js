import fs from 'fs';
import path from 'path';

// The page's own source: tests, test helpers and the generated WASM glue
// left out.
function pageFiles(folder = __dirname, found = []) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!['wasm', 'test-utils'].includes(entry.name)) pageFiles(full, found);
    } else if (/\.jsx?$/.test(entry.name) && !/(\.test|setupTests)\.jsx?$/.test(entry.name)) {
      found.push([path.relative(__dirname, full), fs.readFileSync(full, 'utf8')]);
    }
  }
  return found;
}

// Comments may name what the code must not use.
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// A wallet is made in this page and leaves it on paper. Nothing of it is
// kept in the browser, written to the console or sent anywhere.
test('the page keeps nothing in the browser and talks to nobody', () => {
  const banned = [
    /\blocalStorage\b/,
    /\bsessionStorage\b/,
    /\bindexedDB\b/i,
    /document\.cookie/,
    /\bcaches\./,
    /serviceWorker/,
    /\bfetch\(/,
    /XMLHttpRequest/,
    /sendBeacon/,
    /\bWebSocket\b/,
    /\bEventSource\b/,
    /\bconsole\./,
  ];
  const files = pageFiles();
  expect(files.map(([file]) => file.replace(/\\/g, '/'))).toEqual(
    expect.arrayContaining(['App.jsx', 'index.jsx', 'flow/Flow.jsx', 'flow/entropy.js', 'sheet/Sheet.jsx', 'sheet/phrase.js', 'i18n/index.js'])
  );
  for (const [file, source] of files) {
    const code = codeOf(source);
    for (const rule of banned) {
      expect([file, String(rule), rule.test(code)]).toEqual([file, String(rule), false]);
    }
  }
});

test('the check can fail: it sees what a comment does not hide', () => {
  expect(/\blocalStorage\b/.test(codeOf('// never localStorage\nconst a = 1;'))).toBe(false);
  expect(/\blocalStorage\b/.test(codeOf('const a = localStorage; // no'))).toBe(true);
});
