import { normalizeWord, pickPositions, secureIndex, wordsMatch } from './checkWords';

const WORDS = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual'.split(' ');

test('three different positions are asked, in reading order, within the 24', () => {
  for (let run = 0; run < 200; run++) {
    const positions = pickPositions();
    expect(positions).toHaveLength(3);
    expect(new Set(positions).size).toBe(3);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    for (const position of positions) {
      expect(Number.isInteger(position)).toBe(true);
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThan(24);
    }
  }
});

test('a position drawn twice is drawn again, not asked twice', () => {
  const draws = [5, 5, 5, 2, 2, 23];
  let call = 0;
  expect(pickPositions(3, 24, () => draws[call++])).toEqual([2, 5, 23]);
});

test('a random source stuck on one value still gets three positions, and no endless loop', () => {
  let draws = 0;
  const positions = pickPositions(3, 24, () => { draws++; return 7; });
  expect(positions).toEqual([0, 1, 7]);
  expect(draws).toBeLessThanOrEqual(64);
});

test('over many draws every one of the 24 words gets asked', () => {
  const seen = new Set();
  for (let run = 0; run < 400; run++) pickPositions().forEach((position) => seen.add(position));
  expect(seen.size).toBe(24);
});

test('the positions come from the secure random source, without bias', () => {
  const values = [0xffffffff, 0xfffffff0, 7];
  let call = 0;
  const source = {
    getRandomValues(box) {
      box[0] = values[call++];
      return box;
    },
  };
  // 2^32 is not a multiple of 24: the top values are thrown away, so that
  // no position is likelier than another.
  expect(secureIndex(24, source)).toBe(7);
  expect(call).toBe(3);
  expect(() => secureIndex(24, null)).toThrow(/secure random/);
});

test('typing is forgiven for case, spaces and stray accents, and for nothing else', () => {
  expect(normalizeWord('  Abandon ')).toBe('abandon');
  expect(normalizeWord('ABSURD')).toBe('absurd');
  expect(normalizeWord('açtion')).toBe('action');
  expect(normalizeWord(undefined)).toBe('');
  expect(normalizeWord('abandon1')).toBe('abandon1');
});

test('the check passes only when all three words are the ones at their positions', () => {
  expect(wordsMatch(['about', 'absurd', 'actual'], WORDS, [3, 8, 23])).toBe(true);
  expect(wordsMatch([' About', 'ABSURD', 'actual '], WORDS, [3, 8, 23])).toBe(true);

  expect(wordsMatch(['about', 'absurd', 'actress'], WORDS, [3, 8, 23])).toBe(false);
  // The right words in the wrong places.
  expect(wordsMatch(['absurd', 'about', 'actual'], WORDS, [3, 8, 23])).toBe(false);
  expect(wordsMatch(['about', 'absurd', ''], WORDS, [3, 8, 23])).toBe(false);
  expect(wordsMatch(['about', 'absurd'], WORDS, [3, 8, 23])).toBe(false);
});

test('nothing passes when there is nothing to compare with', () => {
  expect(wordsMatch([], WORDS, [])).toBe(false);
  expect(wordsMatch(['', '', ''], [], [3, 8, 23])).toBe(false);
  expect(wordsMatch(['', '', ''], WORDS.slice(0, 5), [3, 8, 23])).toBe(false);
  expect(wordsMatch(undefined, WORDS, [3, 8, 23])).toBe(false);
  expect(wordsMatch(['a', 'b', 'c'], WORDS, undefined)).toBe(false);
});
