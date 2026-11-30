import { render, screen } from '@testing-library/react';
import App from './App';

// vi.mock runs before anything else in this file, so the list it fills is
// made with vi.hoisted.
const { mockTemplateRequests } = vi.hoisted(() => ({ mockTemplateRequests: [] }));

vi.mock('./wasm/web', () => ({
  __esModule: true,
  default: () => Promise.resolve({}),
  generate_wallet_with_salt: () => ({}),
}));

vi.mock('./components/template', () => ({
  __esModule: true,
  loadTemplate: () => {
    mockTemplateRequests.push('requested');
    return Promise.reject(new Error('the wallet template image did not load'));
  },
}));

// Someone careful switches the network off before generating.
// The card template has to be in memory by then, so it is asked for when
// the page opens, not when the first wallet is made.
test('asks for the card template when the page opens, before any wallet', async () => {
  render(<App />);

  expect(await screen.findByText(/move your mouse to gather entropy/i)).toBeInTheDocument();
  expect(mockTemplateRequests.length).toBeGreaterThan(0);
});
