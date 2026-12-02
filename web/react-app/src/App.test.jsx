import { render, screen } from '@testing-library/react';
import App from './App';

// The real loader fetches the .wasm file; unit tests replace it with a stub.
// Plain functions, so no mock setting can reset them before the test runs.
vi.mock('./wasm/web', () => ({
  __esModule: true,
  default: () => Promise.resolve({}),
  generate_wallet_with_salt: () => ({}),
}));

test('loads the generator and opens on the preparation, with no wallet made', async () => {
  render(<App />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading the wallet generator.');
  expect(await screen.findByRole('heading', { level: 1, name: 'Keep your ZEC on paper.' })).toBeInTheDocument();
  expect(screen.queryByText('Loading the wallet generator.')).not.toBeInTheDocument();
});

// The site is one page now. An old link to /about must not land on nothing.
test('any other path lands on the page, and the address is put right', async () => {
  window.history.pushState({}, '', '/about?lang=pt-BR');
  try {
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Guarde seus ZEC no papel.' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?lang=pt-BR');
  } finally {
    window.history.pushState({}, '', '/');
  }
});
