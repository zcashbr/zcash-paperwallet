// Wallet data must never reach stdout, stderr or a debugger.
#![deny(clippy::print_stdout, clippy::print_stderr, clippy::dbg_macro)]

pub mod checkpoint;
pub mod paper;

// The exports write files, which the web build never does.
#[cfg(not(target_arch = "wasm32"))]
pub mod pdf;
#[cfg(not(target_arch = "wasm32"))]
pub mod json;
#[cfg(not(target_arch = "wasm32"))]
pub mod secure_file;

pub mod test_vectors;
