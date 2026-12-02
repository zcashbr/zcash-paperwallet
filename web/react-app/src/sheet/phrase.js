// The recovery phrase as words. Kept apart from the drawing code, which
// never receives it.
//
// The 24 words, or fewer if the phrase is not what it should be: the sheet
// then shows the gap instead of hiding it.
export function splitPhrase(phrase) {
  return String(phrase || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}
