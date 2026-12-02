// The texts of the page and of the printed sheet, by language.
//
// A wrong instruction here can cost someone their funds, so a language is
// listed only after a native speaker has read it. English is the source and
// the fallback. The language is never stored: it comes from the address
// (?lang=) or from the browser each time the page opens.
import en from "./locales/en.json";
import ptBR from "./locales/pt-BR.json";

export const DEFAULT_LANGUAGE = "en";

// `short` is what the closed language picker shows, `name` what its list
// shows, `locale` formats the date printed on the sheet.
export const LANGUAGES = [
  { code: "en", short: "EN", name: "English", locale: "en-US", dir: "ltr" },
  { code: "pt-BR", short: "PT", name: "Português", locale: "pt-BR", dir: "ltr" },
];

const TEXTS = { en, "pt-BR": ptBR };

export const isLanguage = (code) => Object.prototype.hasOwnProperty.call(TEXTS, code);

// The text for `key`, with {0}, {1}... replaced by `values`.
// A key the language lacks falls back to English. Tests keep both from
// happening; showing English beats showing nothing.
export function translate(language, key, ...values) {
  const own = isLanguage(language) ? TEXTS[language][key] : undefined;
  const text = typeof own === "string" ? own : TEXTS[DEFAULT_LANGUAGE][key];
  if (typeof text !== "string") return key;
  return text.replace(/\{(\d+)\}/g, (hole, index) =>
    index < values.length ? String(values[index]) : hole
  );
}

// The listed language that best answers a tag such as "pt", "pt-PT" or
// "en-GB", or null. The exact code first, then the same base language.
export function matchLanguage(tag) {
  if (typeof tag !== "string" || tag === "") return null;
  if (isLanguage(tag)) return tag;
  const wanted = tag.toLowerCase();
  const exact = LANGUAGES.find(({ code }) => code.toLowerCase() === wanted);
  if (exact) return exact.code;
  const base = wanted.split("-")[0];
  const sameBase = LANGUAGES.find(({ code }) => code.toLowerCase().split("-")[0] === base);
  return sameBase ? sameBase.code : null;
}

// The first candidate that is a listed language, else English.
export function pickLanguage(candidates = []) {
  for (const candidate of candidates) {
    const match = matchLanguage(candidate);
    if (match) return match;
  }
  return DEFAULT_LANGUAGE;
}

// What the page opens in: ?lang= if it names a listed language, else the
// browser's own order of preference.
export function languageFromEnvironment(
  search = typeof window === "undefined" ? "" : window.location.search,
  preferred = typeof navigator === "undefined" ? [] : navigator.languages || [navigator.language]
) {
  let asked;
  try {
    asked = new URLSearchParams(search).get("lang");
  } catch {
    asked = null;
  }
  return pickLanguage([asked, ...preferred]);
}

export const languageInfo = (code) =>
  LANGUAGES.find((language) => language.code === code) ||
  LANGUAGES.find((language) => language.code === DEFAULT_LANGUAGE);
