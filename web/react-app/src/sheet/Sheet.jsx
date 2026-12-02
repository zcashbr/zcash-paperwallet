import { useEffect, useMemo, useRef } from "react";
import { DEFAULT_LANGUAGE, languageInfo, translate } from "../i18n";
import {
  ZCASH_MARK_FILL_RULE,
  ZCASH_MARK_PATH,
  ZCASH_MARK_VIEWBOX,
} from "../design/brand/zcashMark";
import FoldFigure from "./FoldFigure";
import { addressLines, formatHeight, panelBands, qrCode, rosette } from "./geometry";
import { splitPhrase } from "./phrase";
import "./Sheet.css";

export const WORD_COUNT = 24;
// What stands where a word will be printed.
export const WORD_MASK = "••••••";

// 210 mm in CSS pixels: the width the sheet is laid out at.
const SHEET_WIDTH_PX = (210 * 96) / 25.4;

function Bands({ panel }) {
  return (
    <svg className="g" viewBox="0 0 210 99" aria-hidden="true">
      {panelBands(panel).map((band) =>
        band.paths.map((d, layer) => (
          <path key={`${band.y}-${layer}`} d={d} strokeWidth={band.width} opacity={band.opacity} />
        ))
      )}
    </svg>
  );
}

function Rosette() {
  const { viewBox, paths, dots } = rosette();
  return (
    <svg className="rosette" viewBox={viewBox} aria-hidden="true">
      {paths.map((path, index) => (
        <path key={index} d={path.d} strokeWidth={path.width} />
      ))}
      {dots.map((dot, index) => (
        <circle key={index} cx={dot.cx} cy={dot.cy} r={dot.r} />
      ))}
    </svg>
  );
}

// The official Zcash mark: the media kit path, coloured by the sheet.
function ZcashMark() {
  return (
    <svg className="zcash-mark" viewBox={ZCASH_MARK_VIEWBOX} role="img" aria-label="Zcash">
      <path d={ZCASH_MARK_PATH} fillRule={ZCASH_MARK_FILL_RULE} fill="currentColor" />
    </svg>
  );
}

function Qr({ data, level, label }) {
  const { size, d } = useMemo(() => qrCode(data, level), [data, level]);
  return (
    <svg className="qr-code" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={label}>
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
      <path d={d} fill="#1A1A1A" fillRule="evenodd" />
    </svg>
  );
}

// Shown on screen where the viewing key QR is printed: the outline of a
// code, with nothing of the key in it.
function ViewingKeyMask({ label }) {
  return (
    <svg className="vk-mask" viewBox="0 0 41 41" role="img" aria-label={label}>
      <rect
        x=".5"
        y=".5"
        width="40"
        height="40"
        fill="none"
        stroke="currentColor"
        strokeWidth=".3"
        strokeDasharray="1.2 1.2"
      />
      <g fill="none" stroke="currentColor" strokeWidth="1">
        <rect x="4" y="4" width="6" height="6" />
        <rect x="31" y="4" width="6" height="6" />
        <rect x="4" y="31" width="6" height="6" />
      </g>
      <g fill="currentColor">
        <rect x="6" y="6" width="2" height="2" />
        <rect x="33" y="6" width="2" height="2" />
        <rect x="6" y="33" width="2" height="2" />
        {[13, 16, 19, 22, 25, 28].map((cx) => (
          <circle key={cx} cx={cx} cy="20.5" r=".9" />
        ))}
      </g>
    </svg>
  );
}

function formatDate(date, locale) {
  try {
    return date.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

// Scales the sheet to the width it is given. The scale is a CSS variable
// set from script: the page's security policy allows no inline style.
function useFitToWidth(frameRef) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const fit = () => {
      const width = frame.clientWidth;
      if (width > 0) frame.style.setProperty("--sheet-scale", String(Math.min(1, width / SHEET_WIDTH_PX)));
    };
    fit();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", fit);
      return () => window.removeEventListener("resize", fit);
    }
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frameRef]);
}

// One paper wallet as an A4 sheet.
//
// `showPhrase`: the 24 words are in the sheet only while this is true, which
// is for the length of a print job. The list for copying by hand is not
// part of the sheet.
// `showViewingKey`: the same for the viewing key QR, which shows the
// balance and the history. Left false, neither is anywhere in the page.
// `fold`: on screen, the sheet folds itself in 3D, over and over, and is
// taped (see Sheet.css). The paper side of each panel and the tape are
// only in the page then. Printing ignores it.
function Sheet({
  wallet,
  language = DEFAULT_LANGUAGE,
  showPhrase = false,
  showViewingKey = false,
  ink = "color",
  createdOn,
  fold = false,
}) {
  const frameRef = useRef(null);
  useFitToWidth(frameRef);

  const t = (key, ...values) => translate(language, key, ...values);
  const { locale, dir } = languageInfo(language);
  const date = useMemo(() => createdOn || new Date(), [createdOn]);
  const words = showPhrase ? splitPhrase(wallet.seed) : [];
  const micro = Array(24).fill(t("micro")).join("   ");

  return (
    <div className={fold ? "sheet-frame is-folding" : "sheet-frame"} ref={frameRef}>
      <article
        className={ink === "mono" ? "sheet mono-ink" : "sheet"}
        lang={language}
        dir={dir}
        aria-label={t("a_sheet")}
      >
        <section className="panel pa" aria-label={t("a_pa")}>
          <Bands panel="a" />
          <header className="p-head">
            <span translate="no" lang="en">
              Paper Wallet
            </span>
            <span className="mono">{t("s_net", formatDate(date, locale))}</span>
          </header>
          <div className="seal">
            <Rosette />
            <ZcashMark />
          </div>
          <div className="copy">
            <h3 className="p-title">{t("s_recv")}</h3>
            <p className="p-text">{t("s_recv_t")}</p>
            {/* Read line by line: each line is numbered and ruled, so the
                groups are not taken for columns. */}
            <div className="addr" translate="no" data-testid="sheet-address">
              {addressLines(wallet.address).map((line, index) => (
                <div className="addr-line" key={index}>
                  {line.map((group, at) => (
                    <span key={at}>{group}</span>
                  ))}
                </div>
              ))}
            </div>
            <div className="field">
              <span>{t("s_label")}</span>
              <i />
            </div>
          </div>
          <figure className="qr">
            <Qr data={wallet.address} level="M" label={t("a_qr")} />
            <figcaption>{t("s_scan")}</figcaption>
          </figure>
          <div className="micro" aria-hidden="true">
            {micro}
          </div>
          <span className="tab tab-l" aria-hidden="true">
            <b>{t("s_seal")}</b>
          </span>
          <span className="tab tab-r" aria-hidden="true">
            <b>{t("s_seal")}</b>
          </span>
        </section>

        <div className="fold-line" aria-hidden="true">
          <span>{t("s_fold1")}</span>
        </div>

        <section className="panel pb" aria-label={t("a_pb")}>
          <Bands panel="b" />
          <div className="left">
            <h3 className="p-title">{t("s_phrase")}</h3>
            <p className="p-text">{t("s_phrase_t")}</p>
            <div className="bday">
              <span className="p-cap" translate="no" lang="en">
                Birthday height
              </span>
              <b data-testid="sheet-birthday">{formatHeight(wallet.birthday)}</b>
              <span className="p-text">{t("s_bday_t")}</span>
            </div>
            <p className="p-text">{t("s_bip")}</p>
          </div>
          <ol
            className="words"
            translate="no"
            lang="en"
            data-testid="sheet-words"
            aria-label={showPhrase ? t("s_phrase") : t("a_words_hidden")}
          >
            {Array.from({ length: WORD_COUNT }, (_, index) => (
              <li key={index}>
                <span className="i">{String(index + 1).padStart(2, "0")}</span>
                {showPhrase ? (
                  <span className="w-real">{words[index] || ""}</span>
                ) : (
                  <span className="w-mask" aria-hidden="true">
                    {WORD_MASK}
                  </span>
                )}
              </li>
            ))}
          </ol>
          {/* Some browsers print without telling the page first. The words
              are then still hidden, and the paper has to say so in plain
              terms: a sheet of dots must not pass for a wallet. Shown on
              paper only. */}
          {!showPhrase && (
            <p className="print-fail" data-testid="sheet-print-failed">
              {t("s_print_failed")}
            </p>
          )}
        </section>

        <div className="fold-line" aria-hidden="true">
          <span>{t("s_fold2")}</span>
        </div>

        <section className="panel pc" aria-label={t("a_pc")}>
          <Bands panel="c" />
          <div className="cols">
            <div>
              <h4>{t("s_c2")}</h4>
              <p className="p-text">{t("s_c2t")}</p>
            </div>
            <div>
              <h4>{t("s_c3")}</h4>
              <p className="p-text">{t("s_c3t")}</p>
            </div>
          </div>
          <div className="howto" role="group" aria-label={t("a_howto")}>
            <figure>
              <FoldFigure step={1} label={t("a_fold", 1)} addressLabel={t("fig_addr")} phraseLabel={t("fig_phrase")} />
              <figcaption>{t("s_h1")}</figcaption>
            </figure>
            <figure>
              <FoldFigure step={2} label={t("a_fold", 2)} addressLabel={t("fig_addr")} phraseLabel={t("fig_phrase")} />
              <figcaption>{t("s_h2")}</figcaption>
            </figure>
            <figure>
              <FoldFigure step={3} label={t("a_fold3")} />
              <figcaption>{t("s_h3")}</figcaption>
            </figure>
          </div>
          <aside className="vk">
            <h4 translate="no" lang="en">
              Viewing key
            </h4>
            <div className="vk-qr" data-testid="sheet-viewing-key">
              {showViewingKey ? (
                <Qr data={wallet.ufvk} level="L" label={t("a_vk")} />
              ) : (
                <ViewingKeyMask label={t("a_vk_hidden")} />
              )}
            </div>
            <p className="p-text">{t("s_vk_t")}</p>
          </aside>
          <div className="foot">
            <div className="field">
              <span>{t("s_stored")}</span>
              <i />
            </div>
            <span translate="no">zecpaperwallet.com</span>
          </div>
          <div className="micro" aria-hidden="true">
            {micro}
          </div>
        </section>

        {fold && (
          <>
            {/* The blank side of each panel, and the tape over the seal marks. */}
            <div className="leaf-back back-a" aria-hidden="true" />
            <div className="leaf-back back-b" aria-hidden="true" />
            <div className="leaf-back back-c" aria-hidden="true">
              <i className="tape tape-l" />
              <i className="tape tape-r" />
            </div>
            <div className="tapes" aria-hidden="true">
              <i className="tape tape-l" />
              <i className="tape tape-r" />
            </div>
          </>
        )}
      </article>
    </div>
  );
}

export default Sheet;