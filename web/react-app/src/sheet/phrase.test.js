import fs from 'fs';
import path from 'path';
import { splitPhrase } from './phrase';

test('a phrase is split into its words, whatever the spacing', () => {
  expect(splitPhrase('abandon  ability\nable ')).toEqual(['abandon', 'ability', 'able']);
  expect(splitPhrase('')).toEqual([]);
  expect(splitPhrase(undefined)).toEqual([]);
});

test('splitting the phrase keeps nothing and tells nobody', () => {
  const source = fs.readFileSync(path.join(__dirname, 'phrase.js'), 'utf8');
  expect(source).not.toMatch(/\bimport\b|require\(/);
  expect(source).not.toMatch(/fetch\(|XMLHttpRequest|localStorage|sessionStorage|console\./);
  // One function and no state: nothing declared outside it.
  expect(source.match(/^(const|let|var|export)\b/gm)).toEqual(['export']);
});
