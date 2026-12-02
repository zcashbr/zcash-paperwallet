// "Check your paper": the person types three words of the sheet they hold,
// and the page compares them with the wallet it still has in memory. A
// print that came out wrong, or a copy with a slip, is caught here, before
// any funds are sent.

// An integer from 0 to below `limit`, from the secure random source. Which
// words are asked must not be guessable, or a habit of checking only the
// first ones would pass for a check.
export function secureIndex(limit, source = typeof crypto === "undefined" ? undefined : crypto) {
  if (!source || typeof source.getRandomValues !== "function") {
    throw new Error("this browser has no secure random source");
  }
  // Rejection sampling: no value is more likely than another.
  const ceiling = Math.floor(0x100000000 / limit) * limit;
  const box = new Uint32Array(1);
  for (;;) {
    source.getRandomValues(box);
    if (box[0] < ceiling) return box[0] % limit;
  }
}

// `count` different positions out of `total`, in reading order. 0 based.
//
// A random source stuck on one value would never give three different
// positions. After enough draws the rest are taken in order, so the page
// asks for three words instead of freezing.
export function pickPositions(count = 3, total = 24, index = secureIndex) {
  const picked = new Set();
  for (let draws = 0; picked.size < count && draws < 64; draws++) picked.add(index(total));
  for (let position = 0; picked.size < count && position < total; position++) picked.add(position);
  return [...picked].sort((a, b) => a - b);
}

// What was typed, forgiving case, spaces around and accents a keyboard may
// add. BIP-39 words are plain lowercase letters.
export const normalizeWord = (text) =>
  String(text == null ? "" : text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

// True only if every typed word is the word of the phrase at its position.
export function wordsMatch(typed, words, positions) {
  if (!Array.isArray(typed) || !Array.isArray(positions) || typed.length !== positions.length) return false;
  if (positions.length === 0) return false;
  return positions.every((position, k) => {
    const expected = words[position];
    return typeof expected === "string" && expected !== "" && normalizeWord(typed[k]) === normalizeWord(expected);
  });
}
