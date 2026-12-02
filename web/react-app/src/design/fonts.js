// The typefaces of the interface and of the printed sheet, served by the
// site itself. Nothing is asked of a font service: the page has to work
// with the network off, and no third party should learn who opens it.
//
// Latin files only. They cover English and Portuguese, the two languages
// the site ships in. A language in another script needs its own files.
import "@fontsource/sora/latin-400.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";

// One entry per file above, in the form document.fonts.load() takes.
export const FONT_FACES = [
  '400 1em "Sora"',
  '600 1em "Sora"',
  '400 1em "JetBrains Mono"',
  '500 1em "JetBrains Mono"',
];

// A browser fetches a font file the first time some text needs it. Left to
// that, the weight used only on the printed sheet would be requested when
// the wallet already exists, maybe with the network switched off by then.
// So every face is asked for while the page opens.
//
// It resolves either way: a face that does not arrive falls back to a
// system font, and the wallet does not depend on it.
export function loadFonts(fontSet = typeof document === "undefined" ? undefined : document.fonts) {
  if (!fontSet || typeof fontSet.load !== "function") return Promise.resolve([]);
  return Promise.all(
    FONT_FACES.map((face) => {
      try {
        return Promise.resolve(fontSet.load(face)).catch(() => []);
      } catch {
        return Promise.resolve([]);
      }
    })
  );
}
