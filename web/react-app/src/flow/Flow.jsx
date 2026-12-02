import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Sheet from "../sheet/Sheet";
import { splitPhrase } from "../sheet/phrase";
import { LANGUAGES, isLanguage, languageFromEnvironment, languageInfo, translate } from "../i18n";
import lockup from "../design/brand/paper-wallet-lockup.svg";
import symbol from "../design/brand/paper-wallet-symbol.svg";
import { browserEntropy, createCollector } from "./entropy";
import { pickPositions, wordsMatch } from "./checkWords";
import Molecules from "./Molecules";
import ShieldArt from "./ShieldArt";
import "./flow.css";

// The steps. 0 is the preparation, before the numbered ones.
const PREPARE = 0;
const GENERATE = 1;
const PRINT = 2;
const CHECK = 3;
const SEAL = 4;

const RAIL = ["r1", "r2", "r3", "r4"];

// A wallet the page can put on paper: 24 words, a unified address, a
// viewing key and a block height. The generator answers a failure with
// texts in these fields, and those must never be printed as a wallet.
// BIP-39 English words are plain lowercase letters.
export function isWholeWallet(wallet) {
  const words = wallet ? splitPhrase(wallet.seed) : [];
  return Boolean(
    wallet &&
      words.length === 24 &&
      words.every((word) => /^[a-z]+$/.test(word)) &&
      /^u1[0-9a-z]{40,}$/.test(String(wallet.address)) &&
      /^uview1[0-9a-z]{40,}$/.test(String(wallet.ufvk)) &&
      Number.isInteger(wallet.birthday) &&
      wallet.birthday > 0
  );
}

// What the browser says about the network, with no request made: true
// only when it reports that there is none.
function useOffline() {
  const read = () => typeof navigator !== "undefined" && navigator.onLine === false;
  const [offline, setOffline] = useState(read);
  useEffect(() => {
    const update = () => setOffline(read());
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline;
}

// The wave band above the footer, as on the sheet.
const BAND = Array.from({ length: 7 }, (_, layer) => {
  const phase = (layer / 7) * Math.PI * 2;
  let d = "";
  for (let x = 0; x <= 600; x += 1) {
    const y = 7 + 4.4 * Math.sin((2 * Math.PI * x) / 26 + phase) * Math.cos((Math.PI * x) / 150);
    d += (x ? "L" : "M") + x + " " + y.toFixed(2);
  }
  return d;
});

function Flow({ wasm }) {
  const [language, setLanguage] = useState(() => languageFromEnvironment());
  const [step, setStep] = useState(PREPARE);
  // The wallet lives here, in the memory of the page, and nowhere else.
  const [wallet, setWallet] = useState(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  // True for the length of a print job: the only time the words and the
  // viewing key are in the sheet.
  const [printing, setPrinting] = useState(false);
  const [handOpen, setHandOpen] = useState(false);
  const [ask, setAsk] = useState([]);
  const [mismatch, setMismatch] = useState(false);
  // Counts the wrong answers, so that each one is said again.
  const [tries, setTries] = useState(0);
  const [ink, setInk] = useState("color");
  // Counts the wallets started, so that each one collects from zero.
  const [round, setRound] = useState(0);
  // True while the molecules melt into the shield, between the wallet being
  // made and the sheet coming in.
  const [forming, setForming] = useState(false);
  // Whether the molecules are drawn: without WebGL the stage shows the
  // shield as a picture.
  const [drawing, setDrawing] = useState(false);
  const [foldPaused, setFoldPaused] = useState(false);
  const offline = useOffline();

  const printJobStarted = useRef(false);
  const headings = useRef({});
  const inputs = useRef([]);
  const moved = useRef(false);
  const stage = useRef(null);
  const formingNow = useRef(false);

  const t = useCallback((key, ...values) => translate(language, key, ...values), [language]);

  // ---- language: the page says which it is in, for readers and tools
  useEffect(() => {
    const { dir } = languageInfo(language);
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = translate(language, "title");
  }, [language]);

  // ---- a step change moves the focus to its title, for keyboard and readers
  useEffect(() => {
    if (!moved.current) return;
    const heading = headings.current[step];
    if (heading) heading.focus({ preventScroll: true });
    if (window.innerWidth < 960 && typeof window.scrollTo === "function") {
      try {
        window.scrollTo({ top: 0, behavior: "auto" });
      } catch {
        // jsdom and very old browsers: nothing to scroll.
      }
    }
  }, [step, round]);

  const goTo = (next) => {
    moved.current = true;
    setStep(next);
  };

  // ---- making the wallet
  const make = useCallback(
    (entropy) => {
      let made;
      try {
        made = wasm.generate_wallet_with_salt(entropy);
      } catch {
        made = null;
      }
      // The bytes went into the generator; this copy is not needed again.
      entropy.fill(0);
      if (!isWholeWallet(made)) {
        setFailed(true);
        setProgress(0);
        setRound((value) => value + 1);
        return;
      }
      // A wallet is never born with its phrase on screen.
      setPrinting(false);
      setHandOpen(false);
      setFailed(false);
      setAsk([]);
      setMismatch(false);
      setWallet(made);
      setProgress(1);
      // The sheet comes in once the shield is made (see formed).
      formingNow.current = true;
      setForming(true);
    },
    [wasm]
  );

  const formed = useCallback(() => {
    if (!formingNow.current) return;
    formingNow.current = false;
    setForming(false);
    moved.current = true;
    setStep(PRINT);
  }, []);

  // A shield that never reports itself made (a tab hidden meanwhile, a
  // graphics card gone) does not hold the sheet back.
  useEffect(() => {
    if (!forming) return undefined;
    const timer = setTimeout(formed, 4000);
    return () => clearTimeout(timer);
  }, [forming, formed]);

  // ---- step 1: the pointer adds randomness
  useEffect(() => {
    if (step !== GENERATE) return undefined;
    const collector = createCollector();
    let shown = 0;
    let done = false;
    const onMove = (event) => {
      if (done) return;
      if (collector.add(event)) {
        const percent = Math.round(collector.progress() * 100);
        if (percent !== shown) {
          shown = percent;
          setProgress(collector.progress());
        }
      }
      if (collector.isFull()) {
        done = true;
        make(collector.take());
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("touchmove", onMove, { passive: true });
    return () => {
      done = true;
      collector.take().fill(0);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchmove", onMove);
    };
  }, [step, round, make]);

  const generateNow = () => {
    let entropy;
    try {
      entropy = browserEntropy();
    } catch {
      setFailed(true);
      return;
    }
    setProgress(1);
    make(entropy);
  };

  // ---- print jobs
  useEffect(() => {
    // The browser takes the print snapshot as soon as beforeprint returns,
    // so the render that adds the words has to finish inside the handler.
    // A job started from the browser menu closes the list for copying by
    // hand, as the Print button does: no job ends with the words on screen.
    const onBeforePrint = () => {
      printJobStarted.current = true;
      flushSync(() => {
        setHandOpen(false);
        setPrinting(true);
      });
    };
    const onAfterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  // A browser that never reports the end of a print job would leave the
  // words in the sheet. They are not painted on the screen meanwhile (see
  // Sheet.css). The first key or pointer press takes them out of the page:
  // the page gets no input while a print dialog is open, so a press means
  // the dialog is gone.
  //
  // Nothing else ends a job. Ending it early prints a sheet without its
  // words: a browser drops the print style after each preview, with the
  // dialog still open, and draws the next preview from the page as it is.
  useEffect(() => {
    if (!printing) return undefined;
    const end = () => setPrinting(false);
    // Ctrl+P held down repeats the key while the dialog opens.
    const onKey = (event) => {
      const modifier = ["Control", "Meta", "Alt", "Shift"].includes(event.key);
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || modifier) return;
      end();
    };
    window.addEventListener("pointerdown", end, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pagehide", end);
    return () => {
      window.removeEventListener("pointerdown", end, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pagehide", end);
    };
  }, [printing]);

  const askForWords = () => {
    // New positions: nothing typed for the old ones stays under them.
    inputs.current.forEach((input) => {
      if (input) input.value = "";
    });
    setAsk(pickPositions());
    setMismatch(false);
    goTo(CHECK);
  };

  const print = () => {
    setHandOpen(false);
    // Do not depend on beforeprint for the button: put the words in the
    // sheet first, then open the print dialog.
    printJobStarted.current = false;
    flushSync(() => setPrinting(true));
    try {
      window.print();
    } catch {
      // No printing here. Falls through to take the words back out.
    }
    // Where window.print() does nothing no print job began, and the click
    // must not leave the words on screen. A job that did begin is ended by
    // afterprint, or by the next key or pointer press.
    if (!printJobStarted.current) setPrinting(false);
    askForWords();
  };

  const check = (event) => {
    event.preventDefault();
    const typed = inputs.current.map((input) => (input ? input.value : ""));
    const right = wallet ? wordsMatch(typed, splitPhrase(wallet.seed), ask) : false;
    inputs.current.forEach((input) => {
      if (input) input.value = "";
    });
    if (right) {
      setMismatch(false);
      goTo(SEAL);
    } else {
      setMismatch(true);
      setTries((value) => value + 1);
      if (inputs.current[0]) inputs.current[0].focus();
    }
  };

  // From the check step back to the list for copying by hand. Where the
  // browser printed nothing, the person has no paper to check.
  const backToHandCopy = () => {
    setMismatch(false);
    setHandOpen(true);
    goTo(PRINT);
  };

  // "Start over" and "Make another wallet": nothing of this wallet stays.
  const startAgain = () => {
    formingNow.current = false;
    setForming(false);
    setFoldPaused(false);
    setPrinting(false);
    setHandOpen(false);
    setWallet(null);
    setAsk([]);
    setMismatch(false);
    setFailed(false);
    setProgress(0);
    setRound((value) => value + 1);
    goTo(GENERATE);
  };

  const percent = Math.round(progress * 100);
  const coarse = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const heading = (id) => (node) => {
    headings.current[id] = node;
  };

  return (
    <div className="pw">
      <a className="skip" href="#inicio">
        {t("skip")}
      </a>

      {step <= GENERATE && (
        <Molecules stage={stage} progress={progress} forming={forming} onFormed={formed} onDrawing={setDrawing} />
      )}

      <header className="nav">
        <div className="wrap">
          <a className="brand" href="#inicio" aria-label={t("a_brand")}>
            <img className="lockup" src={lockup} alt="" width="181" height="38" />
            <img className="mark" src={symbol} alt="" width="26" height="26" />
          </a>
          <ol className="rail" aria-label={t("steps_aria")}>
            {RAIL.map((key, index) => {
              const number = index + 1;
              const state = number === step ? "is-current" : number < step ? "is-done" : undefined;
              return (
                <li key={key} className={state} aria-current={number === step ? "step" : undefined}>
                  <b>{number}</b>
                  <span>{t(key)}</span>
                </li>
              );
            })}
          </ol>
          <select
            className="lang"
            aria-label={t("lang_aria")}
            value={language}
            onChange={(event) => {
              if (isLanguage(event.target.value)) setLanguage(event.target.value);
            }}
          >
            {LANGUAGES.map(({ code, short, name }) => (
              <option key={code} value={code}>
                {code === language ? short : name}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main
        id="inicio"
        data-step={step}
        className={[handOpen && "hand-open", foldPaused && "fold-paused"].filter(Boolean).join(" ") || undefined}
      >
        <div className="hero">
          <div className="wrap">
            <div className="desk">
              {step === PREPARE && (
                <section className="step" aria-labelledby="h-0">
                  <h1 id="h-0" tabIndex={-1} ref={heading(PREPARE)}>
                    {t("h1")}
                  </h1>
                  <p className="lead" id="prep-lead">
                    {t("lead0")}
                  </p>
                  <ul className="prep" aria-labelledby="prep-lead">
                    <li>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="4.5" y="5" width="15" height="10" rx="1.4" />
                        <path d="M2.5 18.5h19" />
                      </svg>
                      <span>{t("p1")}</span>
                    </li>
                    <li className={offline ? "prep-net is-off" : "prep-net"}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M3.5 10a12.5 12.5 0 0 1 17 0M6.8 13.4a7.6 7.6 0 0 1 10.4 0M10 16.7a2.9 2.9 0 0 1 4 0" />
                        <path className="cut" d="M5 4.5l14 15" />
                        <path d="M5 4.5l14 15" />
                      </svg>
                      <span>{t("p2")}</span>
                      <em className="netstate" role="status">
                        <i aria-hidden="true" />
                        <span>{t(offline ? "net_off" : "net_on")}</span>
                      </em>
                    </li>
                    <li>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M7.5 9V4.5h9V9" />
                        <path d="M7.5 16.5h-2A1.5 1.5 0 0 1 4 15v-4.5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5h-2" />
                        <path d="M7.5 13.5h9v6h-9z" />
                      </svg>
                      <span>{t("p3")}</span>
                    </li>
                    <li>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M8.6 7.5l1.3-2.2h4.2l1.3 2.2" />
                        <rect x="3.5" y="7.5" width="17" height="11" rx="1.8" />
                        <circle cx="12" cy="13" r="3.1" />
                        <path className="cut" d="M4.5 4l15 16.5" />
                        <path d="M4.5 4l15 16.5" />
                      </svg>
                      <span>{t("p4")}</span>
                    </li>
                  </ul>
                  <div className="actions">
                    {/* Online, the safe path is not the main button. */}
                    <button className={offline ? "btn btn-gold" : "btn btn-ghost"} type="button" onClick={() => goTo(GENERATE)}>
                      {t(offline ? "start" : "go_online")}
                    </button>
                  </div>
                </section>
              )}

              {step === GENERATE && (
                <section className="step" aria-labelledby="h-1">
                  <h1 className="h-step" id="h-1" tabIndex={-1} ref={heading(GENERATE)}>
                    {t("h1b")}
                  </h1>
                  <p className="lead" id="mix-how">
                    {t(coarse ? "mix_touch" : "mix")}
                  </p>
                  <div className="mix">
                    <div
                      className="bar"
                      role="progressbar"
                      aria-labelledby="mix-how"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                    >
                      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                        <rect x="0" y="0" width={percent} height="6" />
                      </svg>
                    </div>
                    <div className="mix-row">
                      <span>{t("mix_note")}</span>
                      <span className="mono" data-testid="mix-percent">
                        {percent}%
                      </span>
                    </div>
                  </div>
                  <div className="actions">
                    <button className="btn btn-ghost" type="button" onClick={generateNow} disabled={forming}>
                      {t("auto")}
                    </button>
                  </div>
                  {failed && (
                    <p className="alert" role="alert">
                      {t("gen_failed")}
                    </p>
                  )}
                  <p className={offline ? "nudge is-off" : "nudge"}>
                    <i aria-hidden="true" />
                    <span>{t(offline ? "tip_off" : "tip_on")}</span>
                  </p>
                </section>
              )}

              {step === PRINT && wallet && (
                <section className="step" aria-labelledby="h-2">
                  <h1 className="h-step" id="h-2" tabIndex={-1} ref={heading(PRINT)}>
                    {t("h2")}
                  </h1>
                  <p className="lead">{t("lead2")}</p>
                  <div className="actions">
                    <button className="btn btn-gold" type="button" onClick={print}>
                      {t("print")}
                    </button>
                    <div className="seg" role="group" aria-label={t("ink_aria")}>
                      <button type="button" aria-pressed={ink === "color"} onClick={() => setInk("color")}>
                        {t("color")}
                      </button>
                      <button type="button" aria-pressed={ink === "mono"} onClick={() => setInk("mono")}>
                        {t("bw")}
                      </button>
                    </div>
                  </div>
                  <p className="note">{t("pdf")}</p>
                  <div className="more">
                    <button
                      className="tlink"
                      type="button"
                      aria-expanded={handOpen}
                      aria-controls="handwrap"
                      onClick={() => setHandOpen((open) => !open)}
                    >
                      {t(handOpen ? "hide" : "hand")}
                    </button>
                    <button className="tlink" type="button" onClick={startAgain}>
                      {t("again")}
                    </button>
                  </div>
                  <div className="handwrap" id="handwrap" hidden={!handOpen}>
                    {/* The list exists only while it is open. */}
                    {handOpen && (
                      <>
                        <p className="warn">{t("hand_warn")}</p>
                        <ol className="handcopy" translate="no" lang="en" data-testid="hand-copy">
                          {splitPhrase(wallet.seed).map((word, index) => (
                            <li key={index}>
                              <span>{index + 1}</span>
                              {word}
                            </li>
                          ))}
                        </ol>
                        <button
                          className="btn btn-ghost"
                          type="button"
                          onClick={() => {
                            setHandOpen(false);
                            askForWords();
                          }}
                        >
                          {t("hand_done")}
                        </button>
                      </>
                    )}
                  </div>
                </section>
              )}

              {step === CHECK && wallet && ask.length === 3 && (
                <section className="step" aria-labelledby="h-3">
                  <h1 className="h-step" id="h-3" tabIndex={-1} ref={heading(CHECK)}>
                    {t("h3")}
                  </h1>
                  <p className="lead">
                    {t("ask", ask[0] + 1, ask[1] + 1, ask[2] + 1)}
                  </p>
                  {/* Three words are asked; a word missing elsewhere is for the eye. */}
                  <p className="note">{t("ask_all")}</p>
                  <form className="verify" autoComplete="off" noValidate onSubmit={check}>
                    {[0, 1, 2].map((k) => (
                      <label key={k} htmlFor={`v${k + 1}`}>
                        <span>{t("word", ask[k] + 1)}</span>
                        <input
                          id={`v${k + 1}`}
                          name={`v${k + 1}`}
                          ref={(node) => {
                            inputs.current[k] = node;
                          }}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          aria-describedby="check-result"
                          aria-invalid={mismatch ? "true" : undefined}
                        />
                      </label>
                    ))}
                    <button className="btn btn-gold" type="submit">
                      {t("check")}
                    </button>
                  </form>
                  {/* A new node for each wrong answer: a screen reader says it again. */}
                  <p className={mismatch ? "result bad" : "result"} id="check-result" aria-live="polite">
                    {mismatch ? <span key={tries}>{t("bad")}</span> : ""}
                  </p>
                  <div className="more">
                    <button className="tlink" type="button" onClick={print}>
                      {t("reprint")}
                    </button>
                    {/* Where nothing was printed, the way to paper is still here. */}
                    <button className="tlink" type="button" onClick={backToHandCopy}>
                      {t("hand")}
                    </button>
                    <button className="tlink" type="button" onClick={startAgain}>
                      {t("again")}
                    </button>
                  </div>
                </section>
              )}

              {step === SEAL && wallet && (
                <section className="step" aria-labelledby="h-4">
                  <h1 className="h-step" id="h-4" tabIndex={-1} ref={heading(SEAL)}>
                    {t("h4")}
                  </h1>
                  <p className="lead">{t("lead4")}</p>
                  {/* Each step lights up while the sheet on the right does it. */}
                  <ol className="foldsteps">
                    <li>{t("f1")}</li>
                    <li>{t("f2")}</li>
                    <li>{t("f3")}</li>
                  </ol>
                  <p className="note check">{t("f_check")}</p>
                  {/* Anything that moves for longer than five seconds can be stopped. */}
                  <button
                    className="btn btn-ghost fold-pause"
                    type="button"
                    aria-pressed={foldPaused}
                    onClick={() => setFoldPaused((paused) => !paused)}
                  >
                    {t(foldPaused ? "fold_play" : "fold_pause")}
                  </button>
                  <p className="note">{t("f_note")}</p>
                  <div className="next">
                    <button className="btn btn-ghost" type="button" onClick={startAgain}>
                      {t("another")}
                    </button>
                    <p className="note">{t("another_note")}</p>
                  </div>
                </section>
              )}

              <p className="sr" aria-live="polite" data-testid="status">
                {step === PRINT && wallet ? t("status_ready") : ""}
              </p>
            </div>

            <div className="bench">
              {wallet && step >= PRINT ? (
                // The words and the viewing key are in the sheet for the
                // print job only. The list for copying by hand is apart.
                // On the last step it folds itself, on screen only.
                <Sheet
                  wallet={wallet}
                  language={language}
                  showPhrase={printing}
                  showViewingKey={printing}
                  ink={ink}
                  fold={step === SEAL}
                />
              ) : (
                // The molecules gather here (see Molecules).
                <div className="stage" ref={stage} role="img" aria-label={t("a_stage")}>
                  {!drawing && <ShieldArt />}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <svg className="band" viewBox="0 0 600 14" preserveAspectRatio="none" aria-hidden="true">
        {BAND.map((d, index) => (
          <path key={index} d={d} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <footer>
        <div className="wrap">
          <span>
            {t("by_a")}{" "}
            <a href="https://zcashbr.com" target="_blank" rel="noopener noreferrer">
              Zcash Brasil
            </a>
            {t("by_b")} {t("motto")}
          </span>
          <details>
            <summary>{t("adv")}</summary>
            <p>
              <b>{t("adv_b")}</b> {t("adv_t")}
            </p>
          </details>
        </div>
      </footer>
    </div>
  );
}

export default Flow;