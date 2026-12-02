import fs from 'fs';
import path from 'path';
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  isLanguage,
  languageFromEnvironment,
  languageInfo,
  matchLanguage,
  pickLanguage,
  translate,
} from './index';

const readLocale = (code) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, 'locales', `${code}.json`), 'utf8'));

const en = readLocale('en');
const keys = Object.keys(en);
const holes = (text) => (text.match(/\{\d\}/g) || []).sort().join('');

// Names that stay as they are in every language.
const KEEP = [
  'Paper Wallet', 'Zcash', 'ZEC', 'QR', 'BIP-39', 'PDF',
  'Zodl', 'Zingo', 'Zkool', 'Unified address', 'birthday height',
];

test('only languages a native speaker has read are listed', () => {
  // Adding a code here is a decision, taken after the review of that
  // language. The texts are instructions about money.
  expect(LANGUAGES.map((language) => language.code)).toEqual(['en', 'pt-BR']);
  expect(DEFAULT_LANGUAGE).toBe('en');
});

test('every listed language has a file, and every file is listed', () => {
  const files = fs.readdirSync(path.join(__dirname, 'locales')).sort();
  expect(files).toEqual(LANGUAGES.map((language) => `${language.code}.json`).sort());
  for (const { code } of LANGUAGES) expect(isLanguage(code)).toBe(true);
});

// The page's own source, tests and generated files left out.
const pageSource = () => {
  const files = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!['wasm', 'locales', 'test-utils'].includes(entry.name)) walk(full);
      } else if (/\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name)) {
        files.push(fs.readFileSync(full, 'utf8'));
      }
    }
  };
  walk(path.join(__dirname, '..'));
  return files.join('\n');
};

// A text nobody reads is still a text someone has to translate and review.
test('every text is used by the page', () => {
  const source = pageSource();
  // A key counts as used where it is handed to the translation: t("key"),
  // translate(language, "key"), either side of a choice inside those, or
  // the list of step names. A quoted word elsewhere, as in ink === "color",
  // does not count.
  const rail = /const RAIL = \[([^\]]*)\]/.exec(source)[1];
  const used = (key) => {
    const quoted = `["']${key}["']`;
    return (
      new RegExp(`\\bt\\(\\s*${quoted}`).test(source) ||
      new RegExp(`\\btranslate\\(\\s*\\w+,\\s*${quoted}`).test(source) ||
      new RegExp(`\\bt\\([^()]*[?:]\\s*${quoted}`).test(source) ||
      new RegExp(quoted).test(rail)
    );
  };
  expect(keys.filter((key) => !used(key))).toEqual([]);
  // The check can fail: a word the page only compares with is not a use.
  expect(used('color')).toBe(true);
  expect(used('mono')).toBe(false);
});

// A wallet kept as a file is not a paper wallet: the file stays on the disk,
// in the downloads folder and in whatever backs them up.
test('the texts send people to paper, never to a file', () => {
  const all = keys.map((key) => en[key]).join(' ');
  expect(en.pdf).toMatch(/not .Save as PDF./);
  expect(en.hand).toMatch(/copy by hand/i);
  expect(en.hand_warn).toMatch(/no photos or screenshots/i);
  expect(en.s_print_failed).toMatch(/do not use this wallet/i);
  for (const advice of [/right-click/i, /save (it|the wallet|this page)/i, /download/i]) {
    expect([String(advice), advice.test(all)]).toEqual([String(advice), false]);
  }
});

// The printed sheet says where to restore. A wallet that stopped supporting
// Zcash must not be on the paper: YWallet did at the Ironwood upgrade (its
// README says so) and sends Zcash users to Zkool.
test('the sheet names only wallets that still support Zcash', () => {
  for (const { code } of LANGUAGES) {
    const locale = readLocale(code);
    // The whole list: one preposition, then these three names and no other.
    expect([code, locale.s_c2t]).toEqual([code, expect.stringMatching(/ height (in|na) Zodl, Zingo (or|ou) Zkool\.$/)]);
    for (const [key, text] of Object.entries(locale)) {
      expect([code, key, /ywallet/i.test(text)]).toEqual([code, key, false]);
    }
  }
});

// The molecules of the generate step need WebGL; without it the page shows
// a shield that stands still. An instruction must not send the person
// looking for something the page may not draw.
test('the generate step asks for nothing the page does not show', () => {
  for (const { code } of LANGUAGES) {
    const texts = readLocale(code);
    for (const key of ['h1b', 'mix', 'mix_touch']) {
      expect([code, key, /mol[eé]cul/i.test(texts[key])]).toEqual([code, key, false]);
    }
  }
});

describe.each(LANGUAGES.map((language) => language.code))('%s', (code) => {
  const texts = readLocale(code);

  test('has exactly the keys of English', () => {
    expect(Object.keys(texts).sort()).toEqual([...keys].sort());
  });

  test('has no empty text and no stray space', () => {
    for (const key of keys) {
      expect([key, typeof texts[key]]).toEqual([key, 'string']);
      expect([key, texts[key].trim() !== '']).toEqual([key, true]);
    }
    // by_b follows a link and may begin with a space on purpose.
    for (const key of keys.filter((name) => name !== 'by_b')) {
      expect([key, texts[key]]).toEqual([key, texts[key].trim()]);
    }
  });

  test('keeps every placeholder of the English text', () => {
    for (const key of keys) expect([key, holes(texts[key])]).toEqual([key, holes(en[key])]);
  });

  test('keeps the names that are not translated', () => {
    const expected = keys.flatMap((key) =>
      KEEP.filter((name) => en[key].includes(name)).map((name) => [key, name])
    );
    expect(expected.length).toBeGreaterThan(10);
    for (const [key, name] of expected) {
      expect([key, name, texts[key].includes(name)]).toEqual([key, name, true]);
    }
  });

  test('is plain text: no markup and no control character', () => {
    for (const key of keys) {
      expect([key, /[<>]/.test(texts[key])]).toEqual([key, false]);
      // eslint-disable-next-line no-control-regex
      expect([key, /[\u0000-\u001f\u007f-\u009f]/.test(texts[key])]).toEqual([key, false]);
    }
  });

  test('never promises what the site cannot keep', () => {
    const all = keys.map((key) => texts[key]).join(' ').toLowerCase();
    for (const word of ['100%', 'guarantee', 'garant', 'unhackable', 'impossível', 'impossible']) {
      expect([word, all.includes(word)]).toEqual([word, false]);
    }
  });
});

test('translate fills the placeholders in order', () => {
  expect(translate('en', 'ask', 3, 11, 24)).toBe('Type words 3, 11 and 24.');
  expect(translate('pt-BR', 'ask', 3, 11, 24)).toBe('Digite as palavras 3, 11 e 24.');
  expect(translate('en', 'word', 7)).toBe('Word 7');
});

test('a placeholder without a value is left visible, not filled with "undefined"', () => {
  expect(translate('en', 'ask', 3)).toBe('Type words 3, {1} and {2}.');
});

test('a value is inserted as it is, even if it looks like a placeholder', () => {
  expect(translate('en', 'ask', '{1}', 'b', 'c')).toBe('Type words {1}, b and c.');
});

test('an unknown language or a missing key falls back to English, then to the key', () => {
  expect(translate('xx', 'print')).toBe(en.print);
  expect(translate('constructor', 'print')).toBe(en.print);
  expect(translate('pt-BR', 'no_such_key')).toBe('no_such_key');
  expect(translate('pt-BR', 'toString')).toBe('toString');
});

test('a language tag is matched exactly, then by its base language', () => {
  expect(matchLanguage('pt-BR')).toBe('pt-BR');
  expect(matchLanguage('pt-br')).toBe('pt-BR');
  expect(matchLanguage('pt')).toBe('pt-BR');
  expect(matchLanguage('pt-PT')).toBe('pt-BR');
  expect(matchLanguage('en-GB')).toBe('en');
  expect(matchLanguage('EN')).toBe('en');
  for (const none of ['es', 'ar', 'zh-CN', '', null, undefined, 42, '__proto__', 'constructor']) {
    expect([none, matchLanguage(none)]).toEqual([none, null]);
  }
});

test('the first usable candidate wins, and English is the last resort', () => {
  expect(pickLanguage(['de', 'pt-PT', 'en'])).toBe('pt-BR');
  expect(pickLanguage(['ja', 'ko'])).toBe('en');
  expect(pickLanguage([])).toBe('en');
  expect(pickLanguage()).toBe('en');
});

test('?lang= wins over the browser, and a language not listed is ignored', () => {
  expect(languageFromEnvironment('?lang=pt-BR', ['en-US'])).toBe('pt-BR');
  expect(languageFromEnvironment('?lang=en', ['pt-BR'])).toBe('en');
  expect(languageFromEnvironment('?lang=es', ['pt-BR', 'en'])).toBe('pt-BR');
  expect(languageFromEnvironment('', ['fr-FR', 'pt'])).toBe('pt-BR');
  expect(languageFromEnvironment('?x=1', [])).toBe('en');
});

test('each language says how to write its dates and which way it reads', () => {
  for (const language of LANGUAGES) {
    expect(() => new Intl.DateTimeFormat(language.locale)).not.toThrow();
    expect(['ltr', 'rtl']).toContain(language.dir);
    expect(language.short.length).toBeLessThanOrEqual(3);
  }
  expect(languageInfo('pt-BR').name).toBe('Português');
  expect(languageInfo('xx').code).toBe('en');
});

test('the language is never stored in the browser', () => {
  const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
  expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
});