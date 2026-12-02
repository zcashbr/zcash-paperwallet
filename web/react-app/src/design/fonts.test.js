import fs from 'fs';
import path from 'path';
import { FONT_FACES, loadFonts } from './fonts';

// A Windows checkout may hold the file with CRLF line endings.
const source = fs.readFileSync(path.join(__dirname, 'fonts.js'), 'utf8').replace(/\r\n/g, '\n');

test('asks for every face the page uses', async () => {
  const asked = [];
  const fontSet = { load: (face) => { asked.push(face); return Promise.resolve([{}]); } };

  const loaded = await loadFonts(fontSet);

  expect(asked).toEqual(FONT_FACES);
  expect(loaded).toHaveLength(FONT_FACES.length);
});

test('a face that fails to load does not reject or stop the others', async () => {
  const asked = [];
  const fontSet = {
    load: (face) => {
      asked.push(face);
      if (asked.length === 1) return Promise.reject(new Error('no network'));
      if (asked.length === 2) throw new Error('bad font shorthand');
      return Promise.resolve([{}]);
    },
  };

  await expect(loadFonts(fontSet)).resolves.toHaveLength(FONT_FACES.length);
  expect(asked).toEqual(FONT_FACES);
});

test('does nothing where the browser has no font loading interface', async () => {
  await expect(loadFonts(undefined)).resolves.toEqual([]);
  await expect(loadFonts({})).resolves.toEqual([]);
});

test('there is one face per font file imported, and each file is in the package', () => {
  const imports = [...source.matchAll(/^import "(@fontsource\/[^"]+\.css)";$/gm)].map((m) => m[1]);
  expect(imports).toHaveLength(FONT_FACES.length);

  const fromImports = imports.map((file) => {
    const [, family, weight] = /@fontsource\/([a-z-]+)\/latin-(\d+)\.css/.exec(file);
    return `${weight} ${family}`;
  });
  const fromFaces = FONT_FACES.map((face) => {
    const [, weight, name] = /^(\d+) 1em "([^"]+)"$/.exec(face);
    return `${weight} ${name.toLowerCase().replace(/ /g, '-')}`;
  });
  expect(fromImports).toEqual(fromFaces);

  for (const file of imports) {
    const css = fs.readFileSync(path.join(__dirname, '..', '..', 'node_modules', file), 'utf8');
    // The stylesheet points at files of its own package, never at a URL.
    expect(css).toMatch(/url\(\.\/files\/[a-z0-9-]+\.woff2\)/);
    expect(css).not.toMatch(/https?:/);
  }
});

test('no font is taken from another site', () => {
  expect(source).not.toMatch(/https?:\/\//);
  // Vite keeps the page template at the root of the app.
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|typekit|cdnjs/);
});
