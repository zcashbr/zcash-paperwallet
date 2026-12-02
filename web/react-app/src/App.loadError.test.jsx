import { render, screen } from '@testing-library/react';
import App from './App';

// An old browser that refuses WebAssembly under the page's security policy,
// or a .wasm file that did not arrive.
vi.mock('./wasm/web', () => ({
  __esModule: true,
  default: () => Promise.reject(new Error('WebAssembly.instantiate(): refused')),
  generate_wallet_with_salt: () => ({}),
}));

test('says so when the wallet generator does not load', async () => {
  render(<App />);

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/did not load/i);
  expect(alert).toHaveTextContent(/no wallet was made/i);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.queryByText(/Keep your ZEC/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

// The same message covers a file that did not arrive, so it cannot put the
// blame on the browser alone.
test('the message does not blame the browser before a reload was tried', async () => {
  render(<App />);

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/reload the page/i);
  expect(alert).not.toHaveTextContent(/in this browser/i);
});
