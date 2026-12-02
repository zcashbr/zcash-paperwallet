// A few checks look at where things are in the markup (what is in the sheet,
// what is in the list for copying by hand), which Testing Library queries
// leave out on purpose.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Flow, { isWholeWallet } from './Flow';
import { CONSOLE_METHODS, consoleLeaks, spyOnConsole } from '../test-utils/fakeWallet';

// Shaped like what the generator returns. The phrase is the public BIP-39
// test mnemonic; the other strings are placeholders, not decodable keys.
const WALLET = Object.freeze({
  seed:
    'abandon abandon abandon abandon abandon abandon abandon abandon ' +
    'abandon abandon abandon abandon abandon abandon abandon abandon ' +
    'abandon abandon abandon abandon abandon abandon abandon art',
  ufvk: 'uview1' + 'q'.repeat(504),
  address: 'u1' + 'x'.repeat(211),
  birthday: 3607782,
});
const WORDS = WALLET.seed.split(' ');

const fakeWasm = (wallet = WALLET) => ({ generate_wallet_with_salt: vi.fn(() => wallet) });
const pageText = () => document.body.textContent;
const wordsOnSheet = () =>
  Array.from(document.querySelectorAll('.sheet .words .w-real')).map((node) => node.textContent);
const viewingKeyOnSheet = () => screen.queryByRole('img', { name: 'QR code of the viewing key' }) !== null;

const setOnline = (value) => {
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });
};

async function open(wasm = fakeWasm()) {
  render(<Flow wasm={wasm} />);
  return wasm;
}

async function toGenerate(wasm) {
  const used = await open(wasm);
  await userEvent.click(screen.getByRole('button', { name: /Continue online|Start/ }));
  return used;
}

async function toPrint(wasm) {
  const used = await toGenerate(wasm);
  await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
  await screen.findByRole('heading', { name: 'Ready to print.' });
  return used;
}

// From the print step to the check step, without a printer.
async function toCheck(wasm) {
  const used = await toPrint(wasm);
  await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));
  await userEvent.click(screen.getByRole('button', { name: 'Copied, hide it' }));
  await screen.findByRole('heading', { name: 'Check your paper.' });
  return used;
}

// The positions the page asks for, read from the three labels. 1 based.
const askedPositions = () =>
  [1, 2, 3].map((k) => Number(/\d+/.exec(document.querySelector(`label[for="v${k}"] span`).textContent)[0]));

async function typeAsked(words = WORDS) {
  const positions = askedPositions();
  for (let k = 0; k < 3; k++) {
    await userEvent.type(document.getElementById(`v${k + 1}`), words[positions[k] - 1]);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Check' }));
}

let realPrint;
beforeEach(() => {
  realPrint = window.print;
  window.print = vi.fn();
  setOnline(true);
  window.history.pushState({}, '', '/');
});
afterEach(() => {
  window.print = realPrint;
});

describe('preparation', () => {
  test('the page opens on the four cares, with no step marked and no wallet made', async () => {
    const wasm = await open();

    expect(screen.getByRole('heading', { level: 1, name: 'Keep your ZEC on paper.' })).toBeInTheDocument();
    for (const care of ['Your own computer', 'Internet off.', 'Printer on a cable', 'No cameras.']) {
      expect(pageText()).toContain(care);
    }
    expect(document.querySelector('.rail [aria-current]')).toBeNull();
    expect(wasm.generate_wallet_with_salt).not.toHaveBeenCalled();
    expect(document.querySelector('.sheet')).toBeNull();
  });

  test('online, it says so and the way forward is not the main button', async () => {
    await open();
    expect(screen.getByRole('status')).toHaveTextContent("You're online.");
    expect(screen.getByRole('button', { name: 'Continue online' })).toHaveClass('btn-ghost');
  });

  test('offline, it says so and offers to start', async () => {
    setOnline(false);
    await open();
    expect(screen.getByRole('status')).toHaveTextContent('Offline.');
    expect(screen.getByRole('button', { name: 'Start' })).toHaveClass('btn-gold');
  });

  test('it follows the network going away and coming back, without asking it anything', async () => {
    const realFetch = global.fetch;
    global.fetch = vi.fn();
    try {
      await open();
      setOnline(false);
      act(() => { window.dispatchEvent(new Event('offline')); });
      expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
      setOnline(true);
      act(() => { window.dispatchEvent(new Event('online')); });
      expect(screen.getByRole('button', { name: 'Continue online' })).toBeInTheDocument();
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      global.fetch = realFetch;
    }
  });
});

describe('generating', () => {
  // jsdom draws no WebGL: the molecules give way to the shield as a picture,
  // and the wallet does not wait for a shield to form.
  test('without WebGL the stage shows the shield, and the sheet comes at once', async () => {
    await open();
    const stage = screen.getByRole('img', { name: 'The Zcash shield' });
    expect(stage.querySelector('svg.shield-art')).toBeInTheDocument();
    expect(document.querySelector('.molecules')).toHaveAttribute('aria-hidden', 'true');

    await userEvent.click(screen.getByRole('button', { name: /Continue online|Start/ }));
    expect(screen.getByRole('img', { name: 'The Zcash shield' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    expect(screen.getByRole('heading', { name: 'Ready to print.' })).toBeInTheDocument();
    // The molecules are gone with the step.
    expect(document.querySelector('.molecules')).toBeNull();
  });

  test('the pointer fills the meter and its 512 bytes reach the generator', async () => {
    const realRandom = Math.random;
    Math.random = () => 0.9;
    try {
      const wasm = await toGenerate();
      expect(screen.getByRole('heading', { name: 'Move to mix.' })).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');

      for (let i = 0; i < 256; i++) fireEvent.mouseMove(window, { clientX: i * 3, clientY: i + 5 });
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
      expect(screen.getByTestId('mix-percent')).toHaveTextContent('50%');
      expect(wasm.generate_wallet_with_salt).not.toHaveBeenCalled();

      for (let i = 256; i < 512; i++) fireEvent.mouseMove(window, { clientX: i * 3, clientY: i + 5 });

      expect(wasm.generate_wallet_with_salt).toHaveBeenCalledTimes(1);
      await screen.findByRole('heading', { name: 'Ready to print.' });
    } finally {
      Math.random = realRandom;
    }
  });

  test('the bytes handed over are the pointer samples, in order', async () => {
    const realRandom = Math.random;
    Math.random = () => 0.9;
    const seen = [];
    const wasm = { generate_wallet_with_salt: vi.fn((bytes) => { seen.push(Array.from(bytes)); return WALLET; }) };
    try {
      await toGenerate(wasm);
      for (let i = 0; i < 512; i++) fireEvent.mouseMove(window, { clientX: i * 3, clientY: i + 5 });
      expect(seen).toHaveLength(1);
      expect(seen[0]).toEqual(Array.from({ length: 512 }, (_, i) => ((i * 3) ^ (i + 5)) % 255));
    } finally {
      Math.random = realRandom;
    }
  });

  test('a finger works like the pointer', async () => {
    const realRandom = Math.random;
    Math.random = () => 0.9;
    try {
      const wasm = await toGenerate();
      for (let i = 0; i < 512; i++) {
        fireEvent.touchMove(window, { touches: [{ clientX: i + 1, clientY: i * 2 }] });
      }
      expect(wasm.generate_wallet_with_salt).toHaveBeenCalledTimes(1);
    } finally {
      Math.random = realRandom;
    }
  });

  test('"Generate now" hands over 512 bytes of the secure random source, then wipes its copy', async () => {
    const pattern = (i) => (i * 7 + 3) % 256;
    const source = vi.spyOn(global.crypto, 'getRandomValues').mockImplementation((box) => {
      for (let i = 0; i < box.length; i++) box[i] = pattern(i);
      return box;
    });
    // What the generator is given, copied at the moment of the call.
    const seen = [];
    const wasm = { generate_wallet_with_salt: vi.fn((bytes) => { seen.push(Array.from(bytes)); return WALLET; }) };
    try {
      await toPrint(wasm);
    } finally {
      source.mockRestore();
    }

    expect(seen).toEqual([Array.from({ length: 512 }, (_, i) => pattern(i))]);
    const [bytes] = wasm.generate_wallet_with_salt.mock.calls[0];
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(bytes)).toEqual(Array(512).fill(0));
  });

  test('pointer movement before the generate step makes nothing', async () => {
    const wasm = await open();
    for (let i = 0; i < 2000; i++) fireEvent.mouseMove(window, { clientX: i, clientY: i * 2 });
    expect(wasm.generate_wallet_with_salt).not.toHaveBeenCalled();
  });

  test.each([
    ['an error text in place of the phrase', { ...WALLET, seed: 'Error: Could not retrieve seed' }],
    ['a phrase of 23 words', { ...WALLET, seed: WORDS.slice(0, 23).join(' ') }],
    ['24 pieces that are not words', { ...WALLET, seed: WORDS.slice(0, 23).concat('Error:').join(' ') }],
    ['an error text in place of the address', { ...WALLET, address: 'Error: No unified address' }],
    ['an error text in place of the viewing key', { ...WALLET, ufvk: 'Error: No UFVK' }],
    ['no birthday', { ...WALLET, birthday: 0 }],
    ['nothing', null],
  ])('a generator that answers with %s gives no sheet, and the page says so', async (_, broken) => {
    await toGenerate(fakeWasm(broken));
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));

    expect(screen.getByRole('alert')).toHaveTextContent('The wallet could not be made.');
    expect(document.querySelector('.sheet')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Move to mix.' })).toBeInTheDocument();
    expect(pageText()).not.toContain('Error:');
  });

  test('a generator that throws gives no sheet either', async () => {
    const wasm = { generate_wallet_with_salt: vi.fn(() => { throw new Error('unreachable'); }) };
    await toGenerate(wasm);
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(document.querySelector('.sheet')).toBeNull();
  });

  test('what counts as a wallet', () => {
    expect(isWholeWallet(WALLET)).toBe(true);
    expect(isWholeWallet(null)).toBe(false);
    expect(isWholeWallet({})).toBe(false);
    expect(isWholeWallet({ ...WALLET, birthday: '3607782' })).toBe(false);
    expect(isWholeWallet({ ...WALLET, address: 'zs1' + 'x'.repeat(70) })).toBe(false);
  });
});

describe('the print step', () => {
  test('the sheet is there with the address, and the phrase and the viewing key are not', async () => {
    await toPrint();

    expect(screen.getByRole('article', { name: 'Paper wallet, the sheet to print' })).toBeInTheDocument();
    expect(screen.getByTestId('sheet-address').textContent).toBe(WALLET.address);
    expect(pageText()).not.toContain('abandon');
    expect(pageText()).not.toContain(WALLET.ufvk);
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);
    expect(document.querySelector('.rail [aria-current="step"]')).toHaveTextContent('Print');
    expect(screen.getByTestId('status')).toHaveTextContent('Ready. Print it now.');
  });

  test('Print puts the words and the viewing key in the sheet before the dialog opens', async () => {
    await toPrint();
    let atPrint = null;
    window.print = vi.fn(() => { atPrint = { words: wordsOnSheet(), key: viewingKeyOnSheet() }; });

    await userEvent.click(screen.getByRole('button', { name: 'Print' }));

    expect(atPrint).toEqual({ words: WORDS, key: true });
  });

  test('where printing does nothing, the click leaves neither on the page', async () => {
    await toPrint();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));

    expect(window.print).toHaveBeenCalledTimes(1);
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);
    expect(pageText()).not.toContain('abandon');
  });

  test('a browser that cannot print does not break the page', async () => {
    await toPrint();
    window.print = vi.fn(() => { throw new Error('printing is not supported'); });
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(pageText()).not.toContain('abandon');
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
  });

  test('a print job from the browser menu has the words for its snapshot and none after', async () => {
    await toPrint();

    fireEvent(window, new Event('beforeprint'));
    expect(wordsOnSheet()).toEqual(WORDS);
    expect(viewingKeyOnSheet()).toBe(true);

    fireEvent(window, new Event('afterprint'));
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);
  });

  test('a job that never reports its end is ended by the next key or pointer press', async () => {
    await toPrint();
    window.print = vi.fn(() => window.dispatchEvent(new Event('beforeprint')));
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    // The job began and no afterprint came.
    expect(wordsOnSheet()).toEqual(WORDS);

    fireEvent.pointerDown(document.body);
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);

    fireEvent(window, new Event('beforeprint'));
    expect(wordsOnSheet()).toEqual(WORDS);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(wordsOnSheet()).toEqual([]);
  });

  test('while a job is open, nothing but its end or a real press takes the words out', async () => {
    const realMatchMedia = window.matchMedia;
    const asked = [];
    window.matchMedia = vi.fn((query) => {
      asked.push(query);
      return { matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} };
    });
    try {
      await toPrint();
      fireEvent(window, new Event('beforeprint'));
      expect(wordsOnSheet()).toEqual(WORDS);

      // Ctrl+P held down repeats the key; a modifier alone is not a press.
      fireEvent.keyDown(document.body, { key: 'p', ctrlKey: true });
      fireEvent.keyDown(document.body, { key: 'p', metaKey: true });
      fireEvent.keyDown(document.body, { key: 'p', repeat: true });
      fireEvent.keyDown(document.body, { key: 'f', altKey: true });
      for (const key of ['Control', 'Meta', 'Alt', 'Shift']) fireEvent.keyDown(document.body, { key });
      fireEvent.mouseMove(document.body, { clientX: 5, clientY: 5 });
      fireEvent(window, new Event('focus'));
      fireEvent(window, new Event('blur'));
      expect(wordsOnSheet()).toEqual(WORDS);
      expect(viewingKeyOnSheet()).toBe(true);
      // The print style is not watched: a browser drops it between previews.
      expect(asked).not.toContain('print');

      fireEvent(window, new Event('afterprint'));
      expect(wordsOnSheet()).toEqual([]);
      expect(viewingKeyOnSheet()).toBe(false);
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  test('leaving the page ends a job that is still open', async () => {
    await toPrint();
    fireEvent(window, new Event('beforeprint'));
    expect(wordsOnSheet()).toEqual(WORDS);

    fireEvent(window, new Event('pagehide'));
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);
  });

  test('after Print the page asks for three words', async () => {
    await toPrint();
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
    expect(document.querySelector('.rail [aria-current="step"]')).toHaveTextContent('Check');
  });

  test('colour is the default ink, and black and white is one press away', async () => {
    await toPrint();
    const sheet = document.querySelector('.sheet');
    expect(sheet).not.toHaveClass('mono-ink');
    expect(screen.getByRole('button', { name: 'Color' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'B&W' }));
    expect(document.querySelector('.sheet')).toHaveClass('mono-ink');
    expect(screen.getByRole('button', { name: 'B&W' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Color' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('copying by hand', () => {
  test('the list exists only while it is open, numbered, and apart from the sheet', async () => {
    await toPrint();
    expect(screen.queryByTestId('hand-copy')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));
    const items = within(screen.getByTestId('hand-copy')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(WORDS.map((word, i) => `${i + 1}${word}`));
    expect(screen.getByTestId('hand-copy')).toHaveAttribute('lang', 'en');
    expect(screen.getByTestId('hand-copy')).toHaveAttribute('translate', 'no');
    expect(pageText()).toContain('No photos or screenshots.');
    // The sheet itself still shows nothing, and never the viewing key.
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Hide the phrase' }));
    expect(screen.queryByTestId('hand-copy')).toBeNull();
    expect(pageText()).not.toContain('abandon');
  });

  test('"Copied, hide it" takes the words away and asks for three of them', async () => {
    await toCheck();
    expect(pageText()).not.toContain('abandon');
    expect(screen.queryByTestId('hand-copy')).toBeNull();
  });

  test('printing closes the list', async () => {
    await toPrint();
    await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(screen.queryByTestId('hand-copy')).toBeNull();
    expect(pageText()).not.toContain('abandon');
  });

  test('a print job from the browser menu closes the list too, and it stays closed', async () => {
    await toPrint();
    await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));

    fireEvent(window, new Event('beforeprint'));
    expect(screen.queryByTestId('hand-copy')).toBeNull();
    fireEvent(window, new Event('afterprint'));

    expect(screen.queryByTestId('hand-copy')).toBeNull();
    expect(wordsOnSheet()).toEqual([]);
    expect(pageText()).not.toContain('abandon');
  });

  test('a new wallet never opens with the list of the one before', async () => {
    const second = { ...WALLET, seed: WORDS.map(() => 'zoo').slice(0, 23).concat('wrong').join(' ') };
    const wasm = { generate_wallet_with_salt: vi.fn().mockReturnValueOnce(WALLET).mockReturnValueOnce(second) };
    await toPrint(wasm);
    await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));
    expect(screen.getByTestId('hand-copy')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(pageText()).not.toContain('abandon');
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    await screen.findByRole('heading', { name: 'Ready to print.' });

    expect(screen.queryByTestId('hand-copy')).toBeNull();
    expect(pageText()).not.toContain('zoo');
    expect(screen.getByRole('button', { name: 'No printer? Copy by hand' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('checking the paper', () => {
  test('which words are asked comes from the secure random source', async () => {
    // The draws, in order: 17, 4, 4 again (not a new position), 9.
    const draws = [17, 4, 4, 9];
    const source = vi.spyOn(global.crypto, 'getRandomValues').mockImplementation((box) => {
      if (box instanceof Uint32Array) box[0] = draws.shift();
      else box.fill(7);
      return box;
    });
    try {
      await toCheck();
    } finally {
      source.mockRestore();
    }
    expect(askedPositions()).toEqual([5, 10, 18]);
    expect(pageText()).toContain('Type words 5, 10 and 18.');
    expect(draws).toEqual([]);
  });

  test('three different positions are asked, in order', async () => {
    await toCheck();
    const positions = askedPositions();
    expect(new Set(positions).size).toBe(3);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    positions.forEach((position) => {
      expect(position).toBeGreaterThanOrEqual(1);
      expect(position).toBeLessThanOrEqual(24);
    });
    expect(pageText()).toContain(`Type words ${positions[0]}, ${positions[1]} and ${positions[2]}.`);
  });

  test('the right words lead to the seal step', async () => {
    await toCheck();
    await typeAsked();
    expect(screen.getByRole('heading', { name: 'Fold and seal.' })).toBeInTheDocument();
    expect(document.querySelector('.rail [aria-current="step"]')).toHaveTextContent('Seal');
  });

  test('a wrong word keeps the page here, says so and clears what was typed', async () => {
    await toCheck();
    const wrong = WORDS.map(() => 'zebra');
    await typeAsked(wrong);

    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
    expect(pageText()).toContain("A word doesn't match. Look again.");
    for (const id of ['v1', 'v2', 'v3']) expect(document.getElementById(id).value).toBe('');
    expect(document.activeElement).toBe(document.getElementById('v1'));
    // The page does not give the answer away.
    expect(pageText()).not.toContain('abandon');
  });

  test('a second wrong answer is said again, and the fields are marked', async () => {
    await toCheck();
    const wrong = WORDS.map(() => 'zebra');
    expect(document.getElementById('v1')).not.toHaveAttribute('aria-invalid');

    await typeAsked(wrong);
    const live = document.getElementById('check-result');
    expect(live).toHaveAttribute('aria-live', 'polite');
    const first = live.firstChild;
    for (const id of ['v1', 'v2', 'v3']) {
      expect(document.getElementById(id)).toHaveAttribute('aria-invalid', 'true');
      expect(document.getElementById(id)).toHaveAttribute('aria-describedby', 'check-result');
    }

    await typeAsked(wrong);
    expect(live).toHaveTextContent("A word doesn't match. Look again.");
    // Not the same node: the same text left in place would not be read out twice.
    expect(live.firstChild).not.toBe(first);
  });

  test('empty fields do not pass', async () => {
    await toCheck();
    await userEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
  });

  test('the fields ask the browser not to remember or correct what is typed', async () => {
    await toCheck();
    for (const id of ['v1', 'v2', 'v3']) {
      const input = document.getElementById(id);
      expect(input).toHaveAttribute('autocomplete', 'off');
      expect(input).toHaveAttribute('autocapitalize', 'none');
      expect(input).toHaveAttribute('spellcheck', 'false');
    }
  });

  test('it asks to look at all 24 words, not only the three typed', async () => {
    await toCheck();
    expect(pageText()).toContain('First see that all 24 words are on the paper.');
  });

  test('where nothing was printed, the list for copying by hand is one press away', async () => {
    await toPrint();
    // A browser where printing does nothing: the page moves on all the same.
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'No printer? Copy by hand' }));

    expect(screen.getByRole('heading', { name: 'Ready to print.' })).toBeInTheDocument();
    const items = within(screen.getByTestId('hand-copy')).getAllByRole('listitem');
    expect(items.map((item) => item.lastChild.textContent)).toEqual(WORDS);
    // Same wallet, and the sheet still shows nothing.
    expect(screen.getByTestId('sheet-address').textContent).toBe(WALLET.address);
    expect(wordsOnSheet()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Copied, hide it' }));
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
    expect(pageText()).not.toContain('abandon');
  });

  test('"Print again" prints and asks again', async () => {
    await toCheck();
    await userEvent.type(document.getElementById('v1'), 'abandon');
    await userEvent.type(document.getElementById('v3'), 'zebra');

    await userEvent.click(screen.getByRole('button', { name: 'Print again' }));

    expect(window.print).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Check your paper.' })).toBeInTheDocument();
    expect(pageText()).not.toContain('abandon');
    // The positions are drawn again: what was typed for the old ones goes.
    for (const id of ['v1', 'v2', 'v3']) expect(document.getElementById(id).value).toBe('');
  });
});

describe('sealing, and the next wallet', () => {
  test('the seal step shows how to fold and what to look at', async () => {
    await toCheck();
    await typeAsked();
    // The sheet on the right folds itself; the steps say what it does.
    expect(document.querySelector('.sheet-frame.is-folding')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      expect.arrayContaining([
        'Address facing you, fold the middle panel back.',
        'Fold the panel left on top back too, over the words.',
        'Tape both sides at the seal marks. Sign over the tape.',
      ])
    );
    const pause = screen.getByRole('button', { name: 'Pause the fold' });
    expect(pause).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(pause);
    expect(screen.getByRole('button', { name: 'Play the fold' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('main')).toHaveClass('fold-paused');
    expect(pageText()).toContain('Only the address and QR show outside.');
    expect(pageText()).toContain('Seal this one first.');
  });

  test('"Make another wallet" starts from zero and leaves nothing of the first', async () => {
    const second = { ...WALLET, address: 'u1' + 'y'.repeat(211), seed: WORDS.map(() => 'zoo').slice(0, 23).concat('wrong').join(' ') };
    // What the generator is given, copied at the moment of each call.
    const seen = [];
    const wasm = {
      generate_wallet_with_salt: vi.fn((bytes) => {
        seen.push(Array.from(bytes));
        return seen.length === 1 ? WALLET : second;
      }),
    };
    await toCheck(wasm);
    await typeAsked();

    await userEvent.click(screen.getByRole('button', { name: 'Make another wallet' }));

    expect(screen.getByRole('heading', { name: 'Move to mix.' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(document.querySelector('.sheet')).toBeNull();
    expect(pageText()).not.toContain(WALLET.address);
    expect(pageText()).not.toContain('abandon');

    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    await screen.findByRole('heading', { name: 'Ready to print.' });
    expect(wasm.generate_wallet_with_salt).toHaveBeenCalledTimes(2);
    // New randomness for the new wallet, not the bytes of the first.
    expect(seen).toHaveLength(2);
    expect(seen[1]).not.toEqual(seen[0]);
    for (const bytes of seen) expect(new Set(bytes).size).toBeGreaterThan(32);
    expect(screen.getByTestId('sheet-address').textContent).toBe(second.address);
    expect(pageText()).not.toContain(WALLET.address);
  });

  test('"Start over" on the print step drops the wallet too', async () => {
    await toPrint();
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(document.querySelector('.sheet')).toBeNull();
    expect(pageText()).not.toContain(WALLET.address);
    expect(screen.getByRole('heading', { name: 'Move to mix.' })).toBeInTheDocument();
  });

  test('a stray print event before a wallet exists does not show the next one', async () => {
    await toGenerate();
    fireEvent(window, new Event('beforeprint'));
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    await screen.findByRole('heading', { name: 'Ready to print.' });
    expect(wordsOnSheet()).toEqual([]);
    expect(viewingKeyOnSheet()).toBe(false);
  });
});

describe('language, focus and what the page keeps', () => {
  test('the language can be changed at any step, page and sheet together', async () => {
    await toPrint();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'pt-BR');

    expect(screen.getByRole('heading', { name: 'Pronta para imprimir.' })).toBeInTheDocument();
    expect(pageText()).toContain('Frase de recuperação');
    expect(document.documentElement).toHaveAttribute('lang', 'pt-BR');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(document.title).toBe('Paper Wallet');
    // The same wallet: changing language makes nothing new.
    expect(screen.getByTestId('sheet-address').textContent).toBe(WALLET.address);
  });

  test('the page opens in the language the address asks for', async () => {
    window.history.pushState({}, '', '/?lang=pt-BR');
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Guarde seus ZEC no papel.' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Idioma' })).toHaveValue('pt-BR');
  });

  test('only reviewed languages are offered', async () => {
    await open();
    const options = within(screen.getByRole('combobox', { name: 'Language' })).getAllByRole('option');
    expect(options.map((option) => option.value)).toEqual(['en', 'pt-BR']);
  });

  test('every screen has one top title, the title of its step', async () => {
    const top = () => screen.getAllByRole('heading', { level: 1 }).map((node) => node.textContent);
    await open();
    expect(top()).toEqual(['Keep your ZEC on paper.']);
    await userEvent.click(screen.getByRole('button', { name: /Continue online|Start/ }));
    expect(top()).toEqual(['Move to mix.']);
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    expect(top()).toEqual(['Ready to print.']);
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(top()).toEqual(['Check your paper.']);
    await typeAsked();
    expect(top()).toEqual(['Fold and seal.']);
  });

  test('each step change puts the focus on the title of the new step', async () => {
    await toGenerate();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Move to mix.' }));
    await userEvent.click(screen.getByRole('button', { name: 'Generate now' }));
    expect(document.activeElement).toBe(await screen.findByRole('heading', { name: 'Ready to print.' }));
  });

  test('on opening, the page does not take the focus', async () => {
    await open();
    expect(document.activeElement).toBe(document.body);
  });

  test('nothing of the wallet is written to the console or to browser storage', async () => {
    const spies = spyOnConsole();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const cookie = vi.spyOn(document, 'cookie', 'set');

    await toCheck();
    await typeAsked();
    fireEvent(window, new Event('beforeprint'));
    fireEvent(window, new Event('afterprint'));
    await userEvent.click(screen.getByRole('button', { name: 'Make another wallet' }));

    expect(consoleLeaks(spies, WALLET)).toEqual([]);
    expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
    expect(CONSOLE_METHODS.length).toBeGreaterThan(5);
    expect(setItem).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
    spies.forEach((spy) => spy.mockRestore());
    setItem.mockRestore();
    cookie.mockRestore();
  });

  test('the footer links out without handing over where the visitor came from', async () => {
    await open();
    const link = screen.getByRole('link', { name: 'Zcash Brasil' });
    expect(link).toHaveAttribute('href', 'https://zcashbr.com');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test("no inline style, which the site's security policy would drop", async () => {
    await toPrint();
    fireEvent(window, new Event('beforeprint'));
    expect(document.body.innerHTML).not.toMatch(/\sstyle=/);
    fireEvent(window, new Event('afterprint'));
  });
});