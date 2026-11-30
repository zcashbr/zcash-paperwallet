import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import WalletCard from "../components/WalletCard";
import WalletCardImg from "../components/WalletCardImg";
import EntropyCollector from "../components/EntropyCollector";
import "./styles.css";

export const GENERATION_FAILED =
  "The wallet could not be generated. No wallet was made. Try again, or reload the page.";

const WORD = /^[a-z]+$/;

// What a wallet from the generator looks like. Anything else is not shown
// and not printed: on failure the generator hands back placeholder strings
// ("Error: ...") and a birthday of 0, which looked like a wallet on screen.
export function isUsableWallet(wallet) {
  if (!wallet || typeof wallet !== "object") return false;
  const { seed, address, ufvk, birthday } = wallet;
  if (typeof seed !== "string") return false;
  const words = seed.split(" ");
  return (
    words.length === 24 &&
    words.every((word) => WORD.test(word)) &&
    typeof address === "string" &&
    /^u1[0-9a-z]+$/.test(address) &&
    typeof ufvk === "string" &&
    /^uview1[0-9a-z]+$/.test(ufvk) &&
    Number.isSafeInteger(birthday) &&
    birthday > 0
  );
}

function Home({ wasm }) {
  const [wallets, setWallets] = useState([]);
  const [userEntropy, setUserEntropy] = useState([]);
  const [textOnly, setTextOnly] = useState(false);
  // The recovery phrase stays off the screen. It is rendered in two cases
  // only: during a print job, or after the user asks to see it.
  const [seedVisible, setSeedVisible] = useState(false);
  const [printing, setPrinting] = useState(false);
  const showSeed = seedVisible || printing;
  // Set by beforeprint: tells the Print button whether a print job began.
  const printJobStarted = useRef(false);
  const [generationFailed, setGenerationFailed] = useState(false);
  // A new value gives a fresh entropy collector, for another try.
  const [collectorRun, setCollectorRun] = useState(0);

  // Every path that takes the phrase off the screen goes through here.
  const hideSeed = () => {
    setSeedVisible(false);
    setPrinting(false);
  };

  useEffect(() => {
    // The browser takes the print snapshot as soon as beforeprint returns,
    // so the render that adds the phrase has to finish inside the handler.
    const onBeforePrint = () => {
      printJobStarted.current = true;
      flushSync(() => setPrinting(true));
    };
    // A print job always ends with the phrase hidden, shown before or not.
    // No other signal is used to end it: hiding too early would print a
    // page without the words. If afterprint never comes, the button hides it.
    const onAfterPrint = () => hideSeed();

    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  // A wallet, or null when the generator failed or returned something else.
  const generate = (entropy) => {
    try {
      const wallet = wasm.generate_wallet_with_salt(entropy);
      return isUsableWallet(wallet) ? wallet : null;
    } catch {
      // A panic in the WASM lands here. Nothing is logged: see QRCodeGenerator.
      return null;
    }
  };

  const handleEntropyCollected = (entropy) => {
    // A wallet is never born with its phrase on screen.
    hideSeed();
    // Use the argument: userEntropy is only set once a wallet exists.
    const wallet = generate(entropy);
    if (!wallet) {
      // The collector said "Generating wallet..." and would stay that way.
      setGenerationFailed(true);
      setCollectorRun((run) => run + 1);
      return;
    }
    setGenerationFailed(false);
    setUserEntropy(entropy);
    setWallets([wallet]);
  };

  const addNewWallet = () => {
    // Nobody asked to see the phrase of the wallet that is about to exist.
    hideSeed();
    const wallet = generate(userEntropy);
    if (!wallet) {
      setGenerationFailed(true);
      return;
    }
    setGenerationFailed(false);
    setWallets((prev) => [...prev, wallet]);
  };

  const printWallets = () => {
    // Do not depend on beforeprint for the button: put the phrase on the
    // page first, then open the print dialog.
    printJobStarted.current = false;
    flushSync(() => setPrinting(true));
    try {
      window.print();
    } catch {
      // No printing here. Falls through to take the phrase back off.
    }
    // Where window.print() does nothing (an in-app browser, for example) no
    // print job began, so the click must not leave the phrase on screen.
    // A job that did begin is ended by afterprint or by the Hide button.
    if (!printJobStarted.current) setPrinting(false);
  };

  const handleCheckBox = (e) => {
    if(e.target && e.target.checked) setTextOnly(e.target.checked);
    else setTextOnly(!textOnly);
  };

  return (
    <div className="home">
      {generationFailed && (
        <p className="seed-note" role="alert">
          {GENERATION_FAILED}
        </p>
      )}
      {wallets.length === 0 && (
        <EntropyCollector key={collectorRun} onEntropyCollected={handleEntropyCollected} />
      )}
      {wallets.length > 0 && (
      <>
        <div className="buttons">
          <button onClick={addNewWallet}>Add New Wallet</button>
          <button onClick={printWallets}>Print</button>
          {/* The button follows what is on the page, so it can always hide it. */}
          <button onClick={() => (showSeed ? hideSeed() : setSeedVisible(true))} aria-pressed={showSeed}>
            {showSeed ? "Hide recovery phrase" : "Show recovery phrase"}
          </button>
          <input type="checkbox" onChange={handleCheckBox} id="textOnly"></input><label htmlFor="textOnly">Text only</label>
         </div>
        {showSeed ? (
          <p className="seed-note">
            The recovery phrase is on screen. Hide it as soon as you are done.
          </p>
        ) : (
          <p className="seed-note">
            The recovery phrase is hidden on screen and appears on the printed page.
            Check that the 24 words are on the paper before you send funds.
            No printer? Show it, copy the 24 words by hand, then hide it again.
          </p>
        )}
        <div className="print-area">
          {wallets.map((wallet, index) => (
            <React.Fragment key={index}>
              {textOnly ? (
                <>
                  <WalletCard wallet={wallet} showSeed={showSeed} />
                  <div className="pagebreak"></div>
                </>
              ) : (
                <WalletCardImg wallet={wallet} showSeed={showSeed} />
              )}
            </React.Fragment>
          ))}
        </div>
      </>
      )}
    </div>
  );
}

export default Home;
