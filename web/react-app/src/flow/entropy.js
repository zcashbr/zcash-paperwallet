// Randomness the person adds by moving the pointer.
//
// The numbers are the ones the site has always collected: for each pointer
// position, (x XOR y) mod 255, kept three times out of four, until there are
// 512 of them. Only how it is shown changed. Inside the generator these
// bytes are mixed with 32 bytes from the browser's secure random source, so
// a poor pointer path does not make a weak wallet.
//
// Nothing here knows anything about the wallet.

export const ENTROPY_SIZE = 512;

// Where the pointer or the first finger is, or null for an event that
// carries no position.
export function pointOf(event) {
  if (!event) return null;
  if (event.type === "touchmove") {
    const touch = event.touches && event.touches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  if (typeof event.clientX === "number" && typeof event.clientY === "number") {
    return { x: event.clientX, y: event.clientY };
  }
  return null;
}

export const sampleOf = (x, y) => (x ^ y) % 255;

// Collects samples until `size` of them are in. `random` decides which
// positions are kept, as before.
export function createCollector({ size = ENTROPY_SIZE, random = Math.random } = {}) {
  const samples = [];
  return {
    // Takes one event. True if a sample was kept.
    add(event) {
      if (samples.length >= size) return false;
      const point = pointOf(event);
      if (!point) return false;
      if (random() > 0.25) {
        samples.push(sampleOf(point.x, point.y));
        return true;
      }
      return false;
    },
    isFull: () => samples.length >= size,
    progress: () => Math.min(1, samples.length / size),
    // The collected bytes. The collector is emptied: the bytes then live
    // only in what this returns.
    take() {
      const bytes = new Uint8Array(samples);
      samples.length = 0;
      return bytes;
    },
  };
}

// For "Generate now": the same number of bytes, from the browser's secure
// random source instead of the pointer. Throws where there is none, so
// that no wallet is ever made from nothing.
export function browserEntropy(size = ENTROPY_SIZE, source = typeof crypto === "undefined" ? undefined : crypto) {
  if (!source || typeof source.getRandomValues !== "function") {
    throw new Error("this browser has no secure random source");
  }
  const bytes = new Uint8Array(size);
  source.getRandomValues(bytes);
  return bytes;
}
