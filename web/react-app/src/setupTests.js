// Adds the DOM matchers (toBeInTheDocument, toHaveTextContent...) to expect.
import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';

// The page uses crypto.getRandomValues for "Generate now" and to pick the
// words it asks back. Should the test DOM lack it, tests get Node's.
if (!globalThis.crypto || typeof globalThis.crypto.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}
