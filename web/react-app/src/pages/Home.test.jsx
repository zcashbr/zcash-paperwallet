import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from './Home';
import {
  FAKE_WALLET,
  consoleLeaks,
  spyOnConsole,
} from '../test-utils/fakeWallet';

// The real collector listens to pointer movement on window. Here a button
// stands in for "the user finished moving the mouse".
vi.mock('../components/EntropyCollector', async () => {
  const React = await import('react');
  return {
    __esModule: true,
    default: ({ onEntropyCollected }) =>
      React.createElement(
        'button',
        { onClick: () => onEntropyCollected(new Uint8Array(512).fill(7)) },
        'finish collecting'
      ),
  };
});

// The image card draws on a canvas, which jsdom does not implement.
vi.mock('../components/WalletCardImg', async () => {
  const React = await import('react');
  return {
    __esModule: true,
    default: ({ showSeed }) =>
      React.createElement('div', {
        'data-testid': 'wallet-img',
        'data-show-seed': String(Boolean(showSeed)),
      }),
  };
});

function fakeWasm() {
  return { generate_wallet_with_salt: vi.fn(() => FAKE_WALLET) };
}

async function generateFirstWallet(wasm) {
  render(<Home wasm={wasm} />);
  await userEvent.click(screen.getByText('finish collecting'));
  await screen.findByTestId('wallet-img');
}

test('feeds the collected pointer entropy to every wallet, the first included', async () => {
  const wasm = fakeWasm();

  await generateFirstWallet(wasm);
  await userEvent.click(screen.getByText('Add New Wallet'));

  expect(wasm.generate_wallet_with_salt).toHaveBeenCalledTimes(2);
  wasm.generate_wallet_with_salt.mock.calls.forEach(([salt]) => {
    expect(salt).toBeInstanceOf(Uint8Array);
    expect(salt).toHaveLength(512);
    expect(Array.from(salt).every((byte) => byte === 7)).toBe(true);
  });
});

test('never writes the generated wallet to the console', async () => {
  const spies = spyOnConsole();

  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByText('Add New Wallet'));

  expect(consoleLeaks(spies)).toEqual([]);
});

const pageText = () => document.body.textContent;

test('text mode keeps the recovery phrase off the screen until asked', async () => {
  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByLabelText('Text only'));

  expect(pageText()).toContain(FAKE_WALLET.address);
  expect(pageText()).not.toContain(FAKE_WALLET.seed);

  await userEvent.click(screen.getByText('Show recovery phrase'));
  expect(pageText()).toContain(FAKE_WALLET.seed);

  await userEvent.click(screen.getByText('Hide recovery phrase'));
  expect(pageText()).not.toContain(FAKE_WALLET.seed);
});

test('text mode puts the phrase on the page only for the print job', async () => {
  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByLabelText('Text only'));

  // The browser takes the print snapshot right after beforeprint returns,
  // so the phrase has to be there with no waiting.
  fireEvent(window, new Event('beforeprint'));
  expect(pageText()).toContain(FAKE_WALLET.seed);

  fireEvent(window, new Event('afterprint'));
  expect(pageText()).not.toContain(FAKE_WALLET.seed);
});

test('image mode hides the phrase the same way', async () => {
  await generateFirstWallet(fakeWasm());
  const card = screen.getByTestId('wallet-img');
  expect(card).toHaveAttribute('data-show-seed', 'false');

  fireEvent(window, new Event('beforeprint'));
  expect(card).toHaveAttribute('data-show-seed', 'true');
  fireEvent(window, new Event('afterprint'));
  expect(card).toHaveAttribute('data-show-seed', 'false');

  await userEvent.click(screen.getByText('Show recovery phrase'));
  expect(card).toHaveAttribute('data-show-seed', 'true');
});

test('adding a wallet hides the recovery phrase again', async () => {
  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByLabelText('Text only'));
  await userEvent.click(screen.getByText('Show recovery phrase'));
  expect(pageText()).toContain(FAKE_WALLET.seed);

  // The new wallet has a phrase nobody asked to see yet.
  await userEvent.click(screen.getByText('Add New Wallet'));
  expect(pageText()).not.toContain(FAKE_WALLET.seed);
  expect(screen.getByText('Show recovery phrase')).toBeInTheDocument();
});

test('the phrase can be hidden even if the browser never reports the end of the print job', async () => {
  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByLabelText('Text only'));

  fireEvent(window, new Event('beforeprint'));
  expect(pageText()).toContain(FAKE_WALLET.seed);

  await userEvent.click(screen.getByText('Hide recovery phrase'));
  expect(pageText()).not.toContain(FAKE_WALLET.seed);
});

test('a print job ends with the phrase hidden, even if it was shown before', async () => {
  await generateFirstWallet(fakeWasm());
  await userEvent.click(screen.getByLabelText('Text only'));
  await userEvent.click(screen.getByText('Show recovery phrase'));

  fireEvent(window, new Event('beforeprint'));
  fireEvent(window, new Event('afterprint'));

  expect(pageText()).not.toContain(FAKE_WALLET.seed);
});

test('the Print button puts the phrase on the page before the print dialog opens', async () => {
  const realPrint = window.print;
  let phraseOnPageAtPrint = false;
  window.print = () => { phraseOnPageAtPrint = pageText().includes(FAKE_WALLET.seed); };

  try {
    await generateFirstWallet(fakeWasm());
    await userEvent.click(screen.getByLabelText('Text only'));
    await userEvent.click(screen.getByText('Print'));

    expect(phraseOnPageAtPrint).toBe(true);
  } finally {
    window.print = realPrint;
  }
});

test('the note tells people to check the paper, and says so when the phrase is on screen', async () => {
  await generateFirstWallet(fakeWasm());
  expect(pageText()).toMatch(/check that the 24 words are on the paper before you send funds/i);
  expect(pageText()).toMatch(/hidden on screen/i);

  await userEvent.click(screen.getByText('Show recovery phrase'));
  expect(pageText()).not.toMatch(/hidden on screen/i);
  expect(pageText()).toMatch(/recovery phrase is on screen/i);
});

// Runs `body` with window.print replaced, then puts the real one back.
async function withPrint(fakePrint, body) {
  const realPrint = window.print;
  window.print = fakePrint;
  try {
    await body();
  } finally {
    window.print = realPrint;
  }
}

test('the Print button takes the phrase back off the page when no print job starts', async () => {
  // An in-app browser where window.print does nothing.
  await withPrint(() => {}, async () => {
    await generateFirstWallet(fakeWasm());
    await userEvent.click(screen.getByLabelText('Text only'));
    await userEvent.click(screen.getByText('Print'));

    expect(pageText()).not.toContain(FAKE_WALLET.seed);
    expect(screen.getByText('Show recovery phrase')).toBeInTheDocument();
  });
});

test('the Print button survives a browser that cannot print', async () => {
  await withPrint(() => { throw new Error('printing is not supported'); }, async () => {
    await generateFirstWallet(fakeWasm());
    await userEvent.click(screen.getByLabelText('Text only'));
    await userEvent.click(screen.getByText('Print'));

    expect(pageText()).not.toContain(FAKE_WALLET.seed);
    expect(screen.getByText('Add New Wallet')).toBeInTheDocument();
  });
});

test('the phrase stays on the page while a print job that started is open', async () => {
  // The job starts (beforeprint) and has not ended yet (no afterprint).
  await withPrint(() => window.dispatchEvent(new Event('beforeprint')), async () => {
    await generateFirstWallet(fakeWasm());
    await userEvent.click(screen.getByLabelText('Text only'));
    await userEvent.click(screen.getByText('Print'));

    expect(pageText()).toContain(FAKE_WALLET.seed);

    fireEvent(window, new Event('afterprint'));
    expect(pageText()).not.toContain(FAKE_WALLET.seed);
  });
});

test('the first wallet starts hidden even after a stray print event', async () => {
  render(<Home wasm={fakeWasm()} />);
  fireEvent(window, new Event('beforeprint'));

  await userEvent.click(screen.getByText('finish collecting'));
  await userEvent.click(await screen.findByLabelText('Text only'));

  expect(pageText()).not.toContain(FAKE_WALLET.seed);
});

// What the generator hands back when it fails: placeholders, not a wallet.
const PLACEHOLDER_WALLET = Object.freeze({
  seed: 'Error: Could not retrieve seed',
  address: 'Error: No unified address',
  ufvk: 'Error: No UFVK',
  birthday: 0,
});

test('a generator that returns placeholders makes no wallet and says so', async () => {
  const wasm = { generate_wallet_with_salt: vi.fn(() => PLACEHOLDER_WALLET) };
  render(<Home wasm={wasm} />);
  await userEvent.click(screen.getByText('finish collecting'));

  expect(await screen.findByRole('alert')).toHaveTextContent(/no wallet was made/i);
  expect(screen.queryByTestId('wallet-img')).not.toBeInTheDocument();
  expect(pageText()).not.toContain(PLACEHOLDER_WALLET.address);
  // A fresh collector, for another try.
  expect(screen.getByText('finish collecting')).toBeInTheDocument();
});

test('a generator that throws makes no wallet, says so, and logs nothing', async () => {
  const spies = spyOnConsole();
  const wasm = {
    generate_wallet_with_salt: vi.fn(() => {
      throw new Error('unreachable');
    }),
  };
  render(<Home wasm={wasm} />);
  await userEvent.click(screen.getByText('finish collecting'));

  expect(await screen.findByRole('alert')).toHaveTextContent(/no wallet was made/i);
  expect(screen.queryByTestId('wallet-img')).not.toBeInTheDocument();
  expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
});

test('the warning goes once a wallet is made', async () => {
  const wasm = {
    generate_wallet_with_salt: vi
      .fn(() => FAKE_WALLET)
      .mockReturnValueOnce(PLACEHOLDER_WALLET),
  };
  render(<Home wasm={wasm} />);
  await userEvent.click(screen.getByText('finish collecting'));
  await screen.findByRole('alert');

  await userEvent.click(screen.getByText('finish collecting'));
  await screen.findByTestId('wallet-img');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('an extra wallet that fails leaves the wallets that are there', async () => {
  const wasm = fakeWasm();
  await generateFirstWallet(wasm);
  wasm.generate_wallet_with_salt.mockImplementation(() => {
    throw new Error('unreachable');
  });

  await userEvent.click(screen.getByText('Add New Wallet'));

  expect(await screen.findByRole('alert')).toHaveTextContent(/no wallet was made/i);
  expect(screen.getAllByTestId('wallet-img')).toHaveLength(1);
});
