# Zcash Paper Wallet Generator

A simple Rust-based application to generate Zcash paper wallets, supporting Unified Addresses (UA) with options to exclude specific receivers.

**Web version:** [zecpaperwallet.com](https://zecpaperwallet.com). It runs entirely in your browser, with the same Rust code compiled to WebAssembly.

## Usage

## Arguments
All arguments are optional.
- --network: Choose the network (main or test). Defaults to main.
- --exclude: Comma-separated list of receivers to exclude. Options are transparent, sapling, orchard. Defaults to none (i.e. encode all receivers).
- --num-wallets: Number of wallets to generate, from 1 to 1000. Defaults to 1.
- --birthday: Print the wallet birthday, the block height the wallet syncs from. Disabled by default.
- --pubkey: Also print the transparent address and its public key.
- --filename <FILENAME>: Export wallet to <FILENAME>. File format will be guessed by file extension. By default, the cli doesn't export and print to stdout. Supported file formats:
  - .pdf: export to a formatted PDF file.
  - .json: export to a json formatted file.

### Files hold the recovery phrase
A .pdf or .json export holds the recovery phrase in clear text. The CLI
creates it readable by your user only (on Linux and macOS), and never
overwrites an existing file. Write it outside synced and shared folders,
print it, check that the 24 words are on the paper, then delete the file.
Printing to stdout leaves the phrase in the terminal scrollback: clear it.

`example.json` and `example.pdf` hold a wallet whose phrase is public. Never
send funds to it.

### Examples
```bash
# Generate a wallet for the main network with only a Orchard receiver:
./target/release/zcash-paperwallet --exclude transparent,sapling

# Generate a wallet for the test network with all receivers but transparent:
./target/release/zcash-paperwallet --network test --exclude transparent

# Generate 3 wallets for the main network:
./target/release/zcash-paperwallet --num-wallets 3

# Generate a wallet for the main network, with all receivers and its birthday
./target/release/zcash-paperwallet --birthday

# The same, exported to a pdf file
./target/release/zcash-paperwallet --birthday --filename my_wallet.pdf
```

## Building from source

To build and run the project, you'll need to have Rust installed.

### **Install Rust**

Visit [Rust's official website](https://www.rust-lang.org/tools/install) and follow the installation instructions:

```bash
# On Linux or macOS
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### **Build the CLI**

```bash
# Clone the repository
git clone https://github.com/zcashbr/zcash-paperwallet.git

cd zcash-paperwallet

# Build the project, with the versions in Cargo.lock
cargo build --release --locked

# Run the CLI
./target/release/zcash-paperwallet
```

`--locked` matters: some of the Zcash crates in Cargo.lock were yanked from
crates.io after the 2026 Orchard advisory, so they only build from the
lockfile. See "Dependencies" below.

## The web app

The site lives in `web/react-app` (React, built with Vite; Node 22.12 or
later). It uses the WASM already built in `web/react-app/src/wasm`, so
`cargo build` is not needed for it.

```bash
cd web/react-app
npm ci            # or npm install
npm run dev       # same as npm start: http://127.0.0.1:3000
npm run test:ci   # unit tests, once
npm run build     # production bundle in ./build
node e2e/serve.js # the bundle with the production headers, http://127.0.0.1:4173
```

Rebuilding the WASM (`npm run build:wasm`) needs Linux or WSL: see
`scripts/build-wasm.sh`. To deploy on a VPS, see `deploy/README.md`.

## Dependencies

`orchard` 0.10, `zcash_primitives` 0.20 and `zcash_client_backend` 0.15 come
before the fix for the Orchard circuit vulnerability of 2026
(CVE-2026-54496, fixed in `orchard` 0.14). That flaw is in proof
verification, which this generator never runs: it only derives keys and
encodes addresses. The crates should still be moved to current versions,
which change their API, and the WASM rebuilt after that.

## Security

The threat model, what was fixed and what is still open: `doc/security.md`.

## Disclaimer
This software is open-source and provided "as is" without any warranty. Use it at your own risk. The developers are not responsible for any loss, damage, or liability arising from the use of this software. Always verify the security of your environment and handle private keys and sensitive data with caution.

## License

[MIT](LICENSE). Maintained by [Zcash Brasil](https://github.com/zcashbr).
