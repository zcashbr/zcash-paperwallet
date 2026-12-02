import React from "react";
import Flow from "./flow/Flow";
import { loadFonts } from "./design/fonts";
import { languageFromEnvironment, translate } from "./i18n";
import initWasm, { generate_wallet_with_salt } from "./wasm/web";
import "./flow/flow.css";

function App() {
  const [wasm, setWasm] = React.useState(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [language] = React.useState(() => languageFromEnvironment());

  React.useEffect(() => {
    // The site is one page. An old link to /about, or any other path, lands
    // on it; the address is put right without loading anything.
    if (window.location.pathname !== "/") {
      window.history.replaceState(null, "", "/" + window.location.search);
    }

    // Ask for the typefaces now, while the page is still loading. Someone
    // careful switches the network off before generating, and nothing may
    // be fetched after that. The sheet itself is drawn from what the page
    // already holds: it needs no image.
    loadFonts();

    const loadWasm = async () => {
      try {
        await initWasm();
      } catch {
        // An old browser that refuses WebAssembly under the page's security
        // policy, or a .wasm file that did not arrive. Say so: the page used
        // to stay on "Loading..." for good.
        setLoadFailed(true);
        return;
      }
      // Hand out the typed wrapper, not what initWasm() resolves to. That is
      // the raw export table: its functions take a pointer and a length, and
      // a Uint8Array passed to them is read as an empty slice, so the
      // collected entropy was dropped without any error.
      setWasm({ generate_wallet_with_salt });
    };
    loadWasm();
  }, []);

  if (loadFailed) {
    return (
      <div className="pw-state" lang={language}>
        <p role="alert">{translate(language, "load_failed")}</p>
      </div>
    );
  }

  if (!wasm) {
    return (
      <div className="pw-state" lang={language}>
        <p role="status">{translate(language, "loading")}</p>
      </div>
    );
  }

  return <Flow wasm={wasm} />;
}

export default App;
