import { render, screen } from '@testing-library/react';
import App from './App';

vi.mock('./wasm/web', () => ({
  __esModule: true,
  default: () => Promise.resolve({}),
  generate_wallet_with_salt: () => ({}),
}));

// vi.mock runs before anything else in this file, so the list it fills is
// made with vi.hoisted.
const { mockFontRequests } = vi.hoisted(() => ({ mockFontRequests: [] }));

vi.mock('./design/fonts', () => ({
  __esModule: true,
  loadFonts: () => {
    mockFontRequests.push('requested');
    return Promise.resolve([]);
  },
}));

// A font file fetched later would be a network request after the wallet
// exists, and would fail for someone who went offline first.
test('asks for the typefaces when the page opens, before any wallet', async () => {
  render(<App />);

  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(mockFontRequests.length).toBeGreaterThan(0);
});
