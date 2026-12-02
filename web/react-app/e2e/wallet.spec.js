const { test, expect } = require('@playwright/test');
const { ORIGIN } = require('./origin');
const {
  addressOnSheet,
  answerCheck,
  askedPositions,
  generateWallet,
  heading,
  moveUntilWallet,
  openPage,
  printToCheck,
  readWordsByHand,
  startGenerating,
  viewingKeyOnPage,
  waitForSheet,
  wordsOnSheet,
} = require('./helpers');

test('generating a wallet makes no network request off the site', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));

  await generateWallet(page);
  await waitForSheet(page);

  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((url) => !url.startsWith(ORIGIN))).toEqual([]);
});

test('the wallet never reaches the browser console', async ({ page }) => {
  const lines = [];
  page.on('console', (message) => lines.push(message.text()));

  await generateWallet(page);
  const words = await readWordsByHand(page);
  expect(words).toHaveLength(24);
  const address = await page.evaluate(addressOnSheet);

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await printToCheck(page);
  await answerCheck(page, words);
  await page.getByRole('button', { name: 'Make another wallet' }).click();

  const phrase = words.join(' ');
  expect(lines.filter((line) => line.includes(phrase) || line.includes(address))).toEqual([]);
  expect(lines.filter((line) => /uview1|"seed"/.test(line))).toEqual([]);
});

test('the opening screen makes no wallet and shows no sheet', async ({ page }) => {
  await openPage(page);

  await expect(heading(page, 'Keep your ZEC on paper.')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(0);
  // Moving the pointer here does nothing: the wallet is made on its own step.
  for (let lap = 0; lap < 12; lap++) {
    await page.mouse.move(200 + ((lap * 137) % 800), 150 + ((lap * 91) % 500), { steps: 40 });
  }
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(heading(page, 'Keep your ZEC on paper.')).toBeVisible();
});

test('the page says whether the browser is online, and offers the safe way when it is not', async ({
  page,
  context,
}) => {
  await openPage(page);
  await expect(page.getByRole('status')).toHaveText("You're online.");
  await expect(page.getByRole('button', { name: 'Continue online' })).toBeVisible();

  const later = [];
  page.on('request', (request) => later.push(request.url()));
  await context.setOffline(true);

  await expect(page.getByRole('status')).toHaveText('Offline.');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  // It learned that from the browser, not by trying the network.
  expect(later).toEqual([]);
});

test('the pointer fills the meter, and the wallet appears when it is full', async ({ page }) => {
  await openPage(page);
  await startGenerating(page);
  const meter = page.getByRole('progressbar');
  await expect(meter).toHaveAttribute('aria-valuenow', '0');

  await page.mouse.move(300, 300, { steps: 60 });
  await page.mouse.move(700, 500, { steps: 60 });
  const part = Number(await meter.getAttribute('aria-valuenow'));
  expect(part).toBeGreaterThan(0);
  expect(part).toBeLessThan(100);
  await expect(page.locator('.sheet')).toHaveCount(0);

  await moveUntilWallet(page);
  await waitForSheet(page);
  expect(await page.evaluate(addressOnSheet)).toMatch(/^u1[0-9a-z]{104}$/);
});

test('"Generate now" makes a wallet without moving the pointer', async ({ page }) => {
  await openPage(page);
  await startGenerating(page);
  await page.getByRole('button', { name: 'Generate now' }).click();

  await expect(heading(page, 'Ready to print.')).toBeVisible();
  expect(await page.evaluate(addressOnSheet)).toMatch(/^u1[0-9a-z]{104}$/);
});

test('the sheet holds the recovery phrase for the print job only', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  expect(await page.evaluate(wordsOnSheet)).toEqual([]);
  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);

  // Print: the words must be in the sheet by the time beforeprint returns.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const duringPrint = await page.evaluate(wordsOnSheet);
  expect(duringPrint).toHaveLength(24);
  for (const word of duringPrint) expect(word).toMatch(/^[a-z]+$/);

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect.poll(() => page.evaluate(wordsOnSheet)).toEqual([]);
});

test('copying by hand shows the words in a list apart, and the sheet stays hidden', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await expect(page.getByTestId('hand-copy')).toHaveCount(0);

  await page.getByRole('button', { name: 'No printer? Copy by hand' }).click();
  const list = page.getByTestId('hand-copy').locator('li');
  await expect(list).toHaveCount(24);
  await expect(page.getByText('No photos or screenshots.')).toBeVisible();
  expect(await page.evaluate(wordsOnSheet)).toEqual([]);
  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);

  // "Copied, hide it": the words go, and three of them are asked back.
  await page.getByRole('button', { name: 'Copied, hide it' }).click();
  await expect(page.getByTestId('hand-copy')).toHaveCount(0);
  await expect(heading(page, 'Check your paper.')).toBeVisible();
});

test('a real print job fires the events the page relies on', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  await page.evaluate(() => {
    window.__printEvents = [];
    window.addEventListener('beforeprint', () => window.__printEvents.push('before'));
    window.addEventListener('afterprint', () => window.__printEvents.push('after'));
  });
  await page.pdf();

  expect(await page.evaluate(() => window.__printEvents)).toEqual(['before', 'after']);
});

test('a print job that never reports its end is ended by the next press', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  expect(await page.evaluate(wordsOnSheet)).toHaveLength(24);

  // No afterprint. The person is back at the page: the job is over.
  await page.mouse.click(5, 300);
  await expect.poll(() => page.evaluate(wordsOnSheet)).toEqual([]);
  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  expect(await page.evaluate(wordsOnSheet)).toHaveLength(24);
  // A modifier alone is not a press: Ctrl+P itself starts with one.
  await page.keyboard.press('Shift');
  expect(await page.evaluate(wordsOnSheet)).toHaveLength(24);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(wordsOnSheet)).toEqual([]);
});

// With the browser's random source pinned, the pointer path is the only
// thing left that can make two wallets differ. If the collected bytes do not
// reach the WASM, both wallets come out the same.
test('the pointer path reaches the wallet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'getRandomValues', {
      value: (array) => {
        array.fill(0);
        return array;
      },
    });
  });

  const addressFor = async (shift) => {
    await generateWallet(page, shift);
    return page.evaluate(addressOnSheet);
  };

  const first = await addressFor(0);
  const second = await addressFor(61);

  expect(first).toMatch(/^u1/);
  expect(second).not.toBe(first);
});

test('a real print job has the phrase on the page for the snapshot, and not after', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  // Registered after the page's own beforeprint listener, so it runs after
  // it: this is the state the browser snapshots for the printed page.
  await page.evaluate(() => {
    window.addEventListener('beforeprint', () => {
      window.__wordsAtSnapshot = Array.from(document.querySelectorAll('.sheet .words .w-real'))
        .map((node) => node.textContent)
        .filter(Boolean);
    });
  });

  await page.pdf({ format: 'A4' });

  expect(await page.evaluate(() => window.__wordsAtSnapshot)).toHaveLength(24);
  await expect.poll(() => page.evaluate(wordsOnSheet)).toEqual([]);
});

test('the Print button leaves nothing on screen where printing does nothing', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  // An in-app browser: window.print exists and does nothing.
  await printToCheck(page);

  expect(await page.evaluate(wordsOnSheet)).toEqual([]);
  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);
});

test('the Print button has the words and the viewing key in the sheet when the dialog opens', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await page.evaluate(() => {
    window.print = () => {
      window.__atPrint = {
        words: document.querySelectorAll('.sheet .words .w-real').length,
        key: document.querySelectorAll('.sheet .vk-qr svg:not(.vk-mask)').length,
      };
    };
  });

  await page.getByRole('button', { name: 'Print', exact: true }).click();

  expect(await page.evaluate(() => window.__atPrint)).toEqual({ words: 24, key: 1 });
});

test('checking the paper: a wrong word stays, the right words lead to the seal', async ({ page }) => {
  await generateWallet(page);
  const words = await readWordsByHand(page);
  await printToCheck(page);

  const positions = await askedPositions(page);
  expect(new Set(positions).size).toBe(3);
  await expect(page.getByText(`Type words ${positions[0]}, ${positions[1]} and ${positions[2]}.`)).toBeVisible();

  await answerCheck(page, words.map(() => 'zebra'));
  await expect(page.getByText("A word doesn't match. Look again.")).toBeVisible();
  await expect(heading(page, 'Check your paper.')).toBeVisible();
  await expect(page.locator('#v1')).toHaveValue('');
  await expect(page.locator('#v1')).toBeFocused();

  await answerCheck(page, words);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();
  await expect(page.getByText('Only the address and QR show outside.')).toBeVisible();
});

test('"Make another wallet" starts from zero and leaves nothing of the first', async ({ page }) => {
  await generateWallet(page);
  const firstWords = await readWordsByHand(page);
  const firstAddress = await page.evaluate(addressOnSheet);
  await printToCheck(page);
  await answerCheck(page, firstWords);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();

  await page.getByRole('button', { name: 'Make another wallet' }).click();

  await expect(heading(page, 'Move to mix.')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.textContent)).not.toContain(firstAddress);

  await moveUntilWallet(page, 37);
  const secondAddress = await page.evaluate(addressOnSheet);
  const secondWords = await readWordsByHand(page);
  expect(secondAddress).toMatch(/^u1[0-9a-z]{104}$/);
  expect(secondAddress).not.toBe(firstAddress);
  expect(secondWords.join(' ')).not.toBe(firstWords.join(' '));
});

test('"Start over" drops the wallet that was on the page', async ({ page }) => {
  await generateWallet(page);
  const address = await page.evaluate(addressOnSheet);

  await page.getByRole('button', { name: 'Start over' }).click();

  await expect(heading(page, 'Move to mix.')).toBeVisible();
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.textContent)).not.toContain(address);
});

// Someone careful goes offline before generating. The sheet is drawn from
// what the page already holds: no image, no font and no code is fetched.
test('a wallet made after going offline gets its whole sheet', async ({ page, context }) => {
  await openPage(page);
  await page.waitForLoadState('networkidle');
  const later = [];
  page.on('request', (request) => later.push(request.url()));

  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await startGenerating(page);
  await expect(page.getByText('Offline. Good to go.')).toBeVisible();
  await moveUntilWallet(page);
  await waitForSheet(page);

  await expect(page.locator('.sheet .rosette path')).toHaveCount(6);
  await expect(page.getByRole('img', { name: 'QR code of the address' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  expect(await page.evaluate(wordsOnSheet)).toHaveLength(24);
  // The words are set in the site's own typeface, not in a fallback.
  const family = await page.locator('.sheet .words .w-real').first().evaluate(async (node) => {
    await document.fonts.ready;
    return document.fonts.check(getComputedStyle(node).font) && getComputedStyle(node).fontFamily;
  });
  expect(family).toMatch(/^"?Sora"?/);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  expect(later).toEqual([]);
});

// Rule of the site: nothing is requested once the page is open.
test('the whole way, twice, asks the network for nothing once the page is open', async ({ page }) => {
  await openPage(page);
  await page.waitForLoadState('networkidle');
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));

  await startGenerating(page);
  await moveUntilWallet(page);
  await waitForSheet(page);
  await page.getByRole('button', { name: 'B&W' }).click();
  const words = await readWordsByHand(page);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await printToCheck(page);
  await answerCheck(page, words);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('pt-BR');
  await expect(heading(page, 'Dobre e lacre.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('en');
  await page.getByRole('button', { name: 'Make another wallet' }).click();
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect(heading(page, 'Ready to print.')).toBeVisible();

  expect(requests).toEqual([]);
});

test('black and white ink leaves no colour on the sheet', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  // Every colour any element of the sheet would send to the printer that
  // is not a grey, with the words and the viewing key in it.
  const coloured = () => {
    const properties = [
      'color', 'backgroundColor', 'fill', 'stroke', 'outlineColor', 'textDecorationColor',
      'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
    ];
    const isGrey = (value) => {
      const numbers = (String(value).match(/[\d.]+/g) || []).map(Number);
      if (!/^rgb/.test(String(value)) || numbers.length < 3) return true;
      const [red, green, blue, alpha = 1] = numbers;
      return alpha === 0 || (red === green && green === blue);
    };
    const found = new Set();
    for (const node of document.querySelectorAll('.sheet, .sheet *')) {
      const style = getComputedStyle(node);
      for (const property of properties) {
        if (!isGrey(style[property])) found.add(`${property}: ${style[property]}`);
      }
    }
    return [...found].sort();
  };

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  // In colour the check finds the gold and the yellow of the mark.
  const inColour = await page.evaluate(coloured);
  expect(inColour).toContain('fill: rgb(244, 183, 40)');
  expect(inColour.length).toBeGreaterThan(2);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  await page.getByRole('button', { name: 'B&W' }).click();
  await expect(page.getByRole('button', { name: 'B&W' })).toHaveAttribute('aria-pressed', 'true');

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  expect(await page.evaluate(coloured)).toEqual([]);
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('.sheet .zcash-mark path')).fill)
  ).toBe('rgb(0, 0, 0)');
  await page.emulateMedia({ media: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
});

test('the language changes page and sheet together, without making a new wallet', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  const address = await page.evaluate(addressOnSheet);

  await page.getByRole('combobox', { name: 'Language' }).selectOption('pt-BR');

  await expect(heading(page, 'Pronta para imprimir.')).toBeVisible();
  await expect(page.locator('.sheet .pb .p-title')).toHaveText('Frase de recuperação');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  expect(await page.evaluate(addressOnSheet)).toBe(address);
});

test('each step change moves the focus to the title of the new step', async ({ page }) => {
  await openPage(page);
  await page.getByRole('button', { name: 'Continue online' }).focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Move to mix.')).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Generate now' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Ready to print.')).toBeFocused();
});

test('an old link to /about lands on the page', async ({ page }) => {
  await page.goto('/about');
  await expect(heading(page, 'Keep your ZEC on paper.')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.getByText('About This Website')).toHaveCount(0);
});

// The page used to stay on "Loading..." for good when the generator failed.
test('a generator that does not load is reported, not waited for', async ({ page }) => {
  await page.route('**/*.wasm', (route) => route.abort());
  await page.goto('/');

  await expect(page.getByRole('alert')).toContainText('The wallet generator did not load');
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
});

// The finger path of the generate step is tested apart, on the events
// themselves; here the wallet is made with the button.
test('on a phone the whole way works by tapping, with nothing wider than the screen', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const sideways = () => document.documentElement.scrollWidth - window.innerWidth;

  await openPage(page);
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Continue online' }).tap();
  await expect(heading(page, 'Move to mix.')).toBeVisible();
  await expect(page.getByText('Drag your finger anywhere on the page.')).toBeVisible();
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Generate now' }).tap();
  await expect(heading(page, 'Ready to print.')).toBeVisible();
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(1);

  // The sheet is readable panels here, not a miniature.
  const sheet = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return {
      width: box('.sheet').width,
      titleSize: parseFloat(getComputedStyle(document.querySelector('.sheet .p-title')).fontSize),
      qr: box('.sheet .pa .qr svg').width,
      columns: getComputedStyle(document.querySelector('.sheet .words')).gridTemplateColumns.split(' ').length,
      scaled: getComputedStyle(document.querySelector('.sheet')).transform,
    };
  });
  expect(sheet.width).toBeLessThanOrEqual(390);
  expect(sheet.width).toBeGreaterThan(300);
  expect(sheet.titleSize).toBeGreaterThan(20);
  expect(sheet.qr).toBeGreaterThan(180);
  expect(sheet.columns).toBe(2);
  expect(sheet.scaled).toBe('none');

  const words = await readWordsByHand(page);
  await printToCheck(page);
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(1);
  await answerCheck(page, words);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();
  expect(await page.evaluate(sideways)).toBeLessThanOrEqual(1);
  await context.close();
});