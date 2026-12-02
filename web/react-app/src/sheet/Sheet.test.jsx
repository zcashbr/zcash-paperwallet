// These tests are about where things are on the sheet: which panel holds the
// words, which holds the viewing key, what a QR path encodes. That is the
// structure of the markup, which Testing Library queries leave out on purpose.
import { render, screen, within } from '@testing-library/react';
import Sheet, { WORD_COUNT, WORD_MASK } from './Sheet';
import { fitFontSize } from './FoldFigure';
import { qrCode } from './geometry';
import { FAKE_WALLET, consoleLeaks, spyOnConsole } from '../test-utils/fakeWallet';

const WORDS = FAKE_WALLET.seed.split(' ');
const DAY = new Date(2026, 10, 26);

const draw = (props = {}) => render(<Sheet wallet={FAKE_WALLET} createdOn={DAY} {...props} />);

test('shows the whole address in groups of eight, and its QR', () => {
  const { container } = draw();

  const groups = [...screen.getByTestId('sheet-address').querySelectorAll('span')].map((s) => s.textContent);
  expect(groups.join('')).toBe(FAKE_WALLET.address);
  expect(groups.slice(0, -1).every((group) => group.length === 8)).toBe(true);

  // Read line by line: four groups to a line.
  const lines = [...screen.getByTestId('sheet-address').querySelectorAll('.addr-line')];
  expect(lines.map((line) => line.querySelectorAll('span').length)).toEqual([4, 4, 1]);
  expect(lines.map((line) => line.textContent).join('')).toBe(FAKE_WALLET.address);

  const qr = screen.getByRole('img', { name: 'QR code of the address' });
  expect(qr.querySelector('path').getAttribute('d')).toBe(qrCode(FAKE_WALLET.address, 'M').d);
  // The rings of the finder patterns are holes cut by the even-odd rule.
  expect(qr.querySelector('path').getAttribute('fill-rule')).toBe('evenodd');
  // The address is public: it is on the outside panel.
  expect(container.querySelector('.pa')).toContainElement(qr);
});

test('shows the birthday height with the digits of the wallet', () => {
  draw();
  expect(screen.getByTestId('sheet-birthday')).toHaveTextContent('3 570 000');
  // And says what the number is for.
  expect(screen.getByTestId('sheet-birthday').parentElement).toHaveTextContent(
    'The wallet syncs from this block.'
  );
});

test('the recovery phrase is nowhere in the page until it is asked for', () => {
  const { container } = draw();

  const html = container.innerHTML;
  expect(html).not.toContain('abandon');
  expect(html).not.toContain(FAKE_WALLET.seed);
  for (const word of new Set(WORDS)) expect(container).not.toHaveTextContent(new RegExp(`\\b${word}\\b`));

  const slots = within(screen.getByTestId('sheet-words')).getAllByRole('listitem');
  expect(slots).toHaveLength(WORD_COUNT);
  for (const slot of slots) expect(slot).toHaveTextContent(WORD_MASK);
  expect(screen.getByRole('list', { name: /hidden on screen/i })).toBeInTheDocument();
});

test('with the phrase shown, the 24 words are there in order, numbered', () => {
  draw({ showPhrase: true });

  const slots = within(screen.getByTestId('sheet-words')).getAllByRole('listitem');
  expect(slots.map((slot) => slot.querySelector('.w-real').textContent)).toEqual(WORDS);
  expect(slots.map((slot) => slot.querySelector('.i').textContent)).toEqual(
    Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'))
  );
  expect(screen.getByTestId('sheet-words')).not.toHaveTextContent(WORD_MASK);
});

// A browser that prints without firing beforeprint would put a sheet of
// dots on paper. The sheet carries a line for that case, shown on paper only.
test('while the words are hidden, the sheet holds the warning a failed print would show', () => {
  draw();
  const note = screen.getByTestId('sheet-print-failed');
  expect(note).toHaveTextContent(/print failed/i);
  expect(note).toHaveTextContent(/do not use this wallet/i);
  expect(note.closest('.pb')).not.toBeNull();
});

test('with the words there, the failed print warning is gone', () => {
  draw({ showPhrase: true });
  expect(screen.queryByTestId('sheet-print-failed')).toBeNull();
});

// BIP-39 words are English whatever the language of the page.
test('the words are marked as English for whoever has the page read out', () => {
  draw({ language: 'pt-BR', showPhrase: true });
  expect(screen.getByTestId('sheet-words')).toHaveAttribute('lang', 'en');
  expect(screen.getByTestId('sheet-words')).toHaveAttribute('translate', 'no');
  // So are the terms the sheet keeps in English.
  for (const term of ['Paper Wallet', 'Birthday height', 'Viewing key']) {
    expect([term, screen.getByText(term).getAttribute('lang')]).toEqual([term, 'en']);
  }
});

test('the phrase is inside the fold, never on the outside panel', () => {
  const { container } = draw({ showPhrase: true, showViewingKey: true });
  expect(container.querySelector('.pa')).not.toHaveTextContent('abandon');
  expect(container.querySelector('.pb')).toHaveTextContent('abandon');
});

test('the viewing key is nowhere in the page until it is asked for', () => {
  const { container } = draw({ showPhrase: true });

  const key = qrCode(FAKE_WALLET.ufvk, 'L');
  expect(container.innerHTML).not.toContain(key.d);
  expect(container.innerHTML).not.toContain(FAKE_WALLET.ufvk);
  expect(screen.getByRole('img', { name: /Viewing key, hidden on screen/ })).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'QR code of the viewing key' })).toBeNull();
});

test('with the viewing key shown, its QR is on the inside panel and only there', () => {
  const { container } = draw({ showViewingKey: true });

  const qr = screen.getByRole('img', { name: 'QR code of the viewing key' });
  expect(qr.querySelector('path').getAttribute('d')).toBe(qrCode(FAKE_WALLET.ufvk, 'L').d);
  expect(container.querySelector('.pc')).toContainElement(qr);
  expect(container.querySelector('.pa')).not.toContainElement(qr);
  // As a code only: the key is not written out.
  expect(container).not.toHaveTextContent(FAKE_WALLET.ufvk);
  expect(screen.queryByRole('img', { name: /hidden on screen/ })).toBeNull();
});

test('showing the phrase does not show the viewing key, and the other way round', () => {
  const key = qrCode(FAKE_WALLET.ufvk, 'L').d;
  expect(draw({ showPhrase: true }).container.innerHTML).not.toContain(key);
  expect(draw({ showViewingKey: true }).container.innerHTML).not.toContain('abandon');
});

// The phrase only exists as words on paper. A QR of it could be photographed
// from across a room and read by any phone.
test('the sheet never encodes the recovery phrase as a QR code', () => {
  const { container } = draw({ showPhrase: true, showViewingKey: true });

  const codes = [...container.querySelectorAll('svg.qr-code path')].map((node) =>
    node.getAttribute('d')
  );
  expect(codes).toEqual([qrCode(FAKE_WALLET.address, 'M').d, qrCode(FAKE_WALLET.ufvk, 'L').d]);
  for (const level of ['L', 'M', 'Q', 'H']) expect(codes).not.toContain(qrCode(FAKE_WALLET.seed, level).d);
});

test('a phrase with a word missing leaves that place empty instead of hiding the gap', () => {
  const short = { ...FAKE_WALLET, seed: WORDS.slice(0, 23).join(' ') };
  render(<Sheet wallet={short} createdOn={DAY} showPhrase />);

  const slots = within(screen.getByTestId('sheet-words')).getAllByRole('listitem');
  expect(slots).toHaveLength(24);
  expect(slots[22].querySelector('.w-real').textContent).toBe('abandon');
  expect(slots[23].querySelector('.w-real').textContent).toBe('');
});

test('carries the official Zcash mark and says what network and day it was made', () => {
  const { container } = draw();
  expect(screen.getByRole('img', { name: 'Zcash' })).toBeInTheDocument();
  expect(container.querySelector('.p-head')).toHaveTextContent('Zcash mainnet · created Nov 26, 2026');
});

test('it is a real wallet: no specimen stamp and no word about sample data', () => {
  const { container } = draw({ showPhrase: true, showViewingKey: true });
  expect(container).not.toHaveTextContent(/specimen|sample|no value|prototype/i);
  expect(screen.getByRole('article', { name: 'Paper wallet, the sheet to print' })).toBeInTheDocument();
});

test('in Portuguese, the texts and the date are Portuguese and the fixed terms stay', () => {
  const { container } = draw({ language: 'pt-BR' });

  expect(screen.getByRole('article')).toHaveAttribute('lang', 'pt-BR');
  expect(container).toHaveTextContent('Frase de recuperação');
  expect(container).toHaveTextContent('Zcash mainnet · gerada em 26 de nov. de 2026');
  expect(container).toHaveTextContent('Birthday height');
  expect(container).toHaveTextContent('Viewing key');
  expect(container).toHaveTextContent('Unified address');
  expect(container).toHaveTextContent('PRIVACIDADE É NORMAL');
});

test('an unknown language falls back to English', () => {
  const { container } = draw({ language: 'xx' });
  expect(container).toHaveTextContent('Recovery phrase');
});

test('black and white ink is a class on the sheet, colour is the default', () => {
  expect(draw().container.querySelector('.sheet')).not.toHaveClass('mono-ink');
  expect(draw({ ink: 'mono' }).container.querySelector('.sheet')).toHaveClass('mono-ink');
});

test('the three fold figures are described for someone who cannot see them', () => {
  draw();
  expect(screen.getByRole('img', { name: 'Fold step 1, side view' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'Fold step 2, side view' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /Step 3: the folded paper from the front/ })).toBeInTheDocument();
});

test('a wide label beside a fold figure is set smaller, a normal one is not', () => {
  expect(fitFontSize('frase', 18)).toBe(5.4);
  // "phrase" is a hair over the room and loses three percent, no more.
  expect(fitFontSize('phrase', 18)).toBeGreaterThan(5.2);
  // A long word is shrunk until it fits the room, and no further.
  expect(fitFontSize('recuperação', 18)).toBeLessThan(5.4);
  expect(fitFontSize('recuperação', 18) * (11 * 3.1) / 5.4).toBeCloseTo(18, 1);
});

test("no inline style, which the site's security policy would drop", () => {
  const { container } = draw({ showPhrase: true, showViewingKey: true });
  expect(container.innerHTML).not.toMatch(/\sstyle=/);
});

test('drawing the sheet writes nothing to the console', () => {
  const spies = spyOnConsole();
  draw({ showPhrase: true, showViewingKey: true });
  expect(consoleLeaks(spies)).toEqual([]);
  expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
  spies.forEach((spy) => spy.mockRestore());
});

// The fold on the last step is drawn by Sheet.css; what the markup gives it
// is a blank back for each panel and the tape, only while it folds.
test('a folding sheet has a blank back for each panel and the tape, and only then', () => {
  const flat = draw();
  expect(flat.container.querySelector('.sheet-frame')).not.toHaveClass('is-folding');
  expect(flat.container.querySelectorAll('.leaf-back, .tape')).toHaveLength(0);
  flat.unmount();

  const { container } = draw({ fold: true });
  expect(container.querySelector('.sheet-frame')).toHaveClass('is-folding');
  const backs = [...container.querySelectorAll('.leaf-back')];
  expect(backs.map((back) => back.className)).toEqual(['leaf-back back-a', 'leaf-back back-b', 'leaf-back back-c']);
  // Blank, and nothing for a reader.
  for (const back of backs) {
    expect(back).toHaveAttribute('aria-hidden', 'true');
    expect(back.textContent).toBe('');
  }
  expect(container.querySelectorAll('.tape')).toHaveLength(4);
  expect(container.querySelector('.tapes')).toHaveAttribute('aria-hidden', 'true');
  // The panels are the same three, with the same words and address.
  expect(container.querySelectorAll('.panel')).toHaveLength(3);
  expect(screen.getByTestId('sheet-address')).toHaveTextContent(FAKE_WALLET.address.slice(0, 8));
});