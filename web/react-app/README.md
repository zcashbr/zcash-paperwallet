# Zcash Paper Wallet: the site

React, built with Vite. The wallet is made in the browser by the WASM in
`src/wasm`, built from the Rust code in `lib/` and `web/` (see
`scripts/build-wasm.sh`). The page asks the network for nothing once it is
open.

Needs Node 22.12 or later (`node -v`).

| Command | What it does |
|---|---|
| `npm ci` | Installs the versions in `package-lock.json` |
| `npm run dev` (or `npm start`) | Dev server on http://127.0.0.1:3000, this machine only |
| `npm run lint` | ESLint, no warning allowed |
| `npm test` | Vitest in watch mode; `npm run test:ci` runs it once |
| `npm run build` | Production bundle in `./build`, hashed files in `./build/static` |
| `node e2e/serve.js` | Serves `./build` with the production headers on http://127.0.0.1:4173 |
| `npm run test:e2e` | Playwright against `./build`: run `npm run build` first |
| `npm run test:scripts` | Tests of the checkpoint script and of the shipped WASM |
| `npm run build:wasm` | Rebuilds the WASM; Linux or WSL only |

The page template is `index.html`, here, not in `public/`. Files in `public/`
are copied as they are. To deploy on a VPS, see `../../deploy/README.md`.
