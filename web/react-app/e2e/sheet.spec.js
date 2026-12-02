const { test, expect } = require('@playwright/test');
const {
  generateWallet,
  pdfPageCount,
  viewingKeyOnPage,
  waitForSheet,
  wordsOnSheet,
} = require('./helpers');

// A4 in PDF points, to the point.
const A4 = { width: 595, height: 842 };

const pdfPageSizes = (buffer) =>
  [...buffer.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => ({
    width: Math.round(Number(m[1])),
    height: Math.round(Number(m[2])),
  }));

// Runs in the page, in print layout: everything that sits where it should
// not. An empty list means the sheet is sound.
const layoutProblems = () => {
  const problems = [];
  const box = (node) => node.getBoundingClientRect();
  const textBox = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  const hasOwnText = (node) =>
    Array.from(node.childNodes).some((child) => child.nodeType === 3 && child.textContent.trim());
  const overlap = (a, b) =>
    a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const sheet = document.querySelector('.sheet');
  const q = (selector) => sheet.querySelector(selector);

  // 1. no text outside its panel, none wider than its box
  sheet.querySelectorAll('.panel').forEach((panel) => {
    const edge = box(panel);
    const name = panel.className.replace('panel ', '');
    panel.querySelectorAll('*').forEach((node) => {
      if (node.closest('svg') || node.closest('.tab') || node.classList.contains('micro')) return;
      if (node.classList.contains('print-fail') || !hasOwnText(node)) return;
      const text = textBox(node);
      if (!text.width) return;
      if (text.bottom > edge.bottom + 0.5 || text.top < edge.top - 0.5 || text.right > edge.right + 0.5 || text.left < edge.left - 0.5) {
        problems.push(`${name}: text outside the panel: "${node.textContent.trim().slice(0, 30)}"`);
      }
    });
  });

  // 2. every text stays in its own column
  ['.pb .left', '.pa .copy', '.pc .cols > *', '.howto figure', '.pc .vk'].forEach((selector) => {
    sheet.querySelectorAll(selector).forEach((column) => {
      const edge = box(column);
      column.querySelectorAll('*').forEach((node) => {
        if (node.closest('svg') || !hasOwnText(node)) return;
        const text = textBox(node);
        if (text.width && (text.right > edge.right + 1.5 || text.left < edge.left - 1.5)) {
          problems.push(`text leaves its column: "${node.textContent.trim().slice(0, 30)}"`);
        }
      });
    });
  });

  // 3. panel A: the address block clears the header, the QR, the seal and the band of small print
  const address = box(q('.addr'));
  if (address.top < box(q('.p-head')).bottom) problems.push('pa: the address runs into the header');
  if (overlap(address, box(q('.pa .qr')))) problems.push('pa: the address runs into the QR');
  if (overlap(address, box(q('.pa .seal')))) problems.push('pa: the address runs into the seal');
  const copy = box(q('.pa .copy'));
  if (copy.bottom > box(q('.pa .micro')).top) problems.push('pa: the text runs into the small print band');
  if (copy.top < box(q('.p-head')).bottom) problems.push('pa: the text runs into the header');
  const groups = Array.from(sheet.querySelectorAll('.addr span'));
  if (box(groups[groups.length - 1]).bottom > copy.bottom + 0.5) problems.push('pa: the address is cut');
  // Each line of the address keeps its groups side by side, on one line.
  sheet.querySelectorAll('.addr-line').forEach((line, index) => {
    const tops = new Set(Array.from(line.querySelectorAll('span')).map((span) => Math.round(box(span).top)));
    if (tops.size !== 1) problems.push(`pa: line ${index + 1} of the address wraps`);
  });

  // 4. panel B: the word grid and the left column stay above the bottom band
  const panelB = box(q('.pb'));
  if (box(q('.words')).bottom > panelB.bottom - 15) problems.push('pb: the word grid is too close to the fold');
  if (textBox(q('.pb .left')).bottom > panelB.bottom - 15) problems.push('pb: the left column is too close to the fold');

  // 5. panel C: columns above the drawings, drawings and viewing key above the footer line
  const lowestText = (root) =>
    Math.max(
      ...Array.from(root.querySelectorAll('*'))
        .filter((node) => !node.closest('svg') && hasOwnText(node))
        .map((node) => textBox(node).bottom)
    );
  const foot = box(q('.pc .foot'));
  if (lowestText(q('.pc .cols')) > box(q('.pc .howto')).top + 1) problems.push('pc: the columns run into the fold drawings');
  if (lowestText(q('.pc .howto')) > foot.top + 1) problems.push('pc: the fold captions run into the footer line');
  if (lowestText(q('.pc .vk')) > foot.top - 2) problems.push('pc: the viewing key text runs into the footer line');
  if (lowestText(q('.pc .foot')) > box(q('.pc .micro')).top + 1) problems.push('pc: the footer runs into the small print band');
  sheet.querySelectorAll('.howto svg text').forEach((label) => {
    const figure = box(label.closest('figure'));
    const text = box(label);
    if (text.width && (text.left < figure.left - 1 || text.right > figure.right + 1)) {
      problems.push(`pc: a drawing label leaves its figure: ${label.textContent}`);
    }
  });

  // 6. the two codes are square and the size the design asks for (38 mm = 143.6 px)
  [q('.pa .qr svg'), q('.vk-qr svg')].forEach((code) => {
    const size = box(code);
    if (Math.abs(size.width - size.height) > 0.5 || Math.abs(size.width - 143.6) > 1.5) {
      problems.push(`a QR is ${size.width.toFixed(1)} by ${size.height.toFixed(1)} px, not 38 mm square`);
    }
  });

  // 7. the sheet is exactly A4 (793.7 by 1122.5 px)
  const page = box(sheet);
  if (Math.abs(page.width - 793.7) > 1 || Math.abs(page.height - 1122.5) > 1) {
    problems.push(`the sheet is ${page.width.toFixed(1)} by ${page.height.toFixed(1)} px, not A4`);
  }
  return problems;
};

// Puts the page in the state the browser prints: print layout, words and
// viewing key in.
async function enterPrint(page) {
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
}

async function leavePrint(page) {
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1280, height: 800 });
}

test('one wallet prints as one A4 page', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });

  expect(pdfPageCount(pdf)).toBe(1);
  expect(pdfPageSizes(pdf)).toEqual([A4]);
});

test('the printed sheet carries the words, and the page has none of them afterwards', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  // Registered after the page's own beforeprint listener, so it runs after
  // it: this is the state the browser snapshots for the printed page.
  // (Written out here: the site's security policy forbids eval in a listener.)
  await page.evaluate(() => {
    window.addEventListener('beforeprint', () => {
      window.__wordsAtSnapshot = Array.from(document.querySelectorAll('.sheet .words .w-real'))
        .map((node) => node.textContent)
        .filter(Boolean);
    });
  });

  await page.pdf({ preferCSSPageSize: true });

  expect(await page.evaluate(() => window.__wordsAtSnapshot)).toHaveLength(24);
  await expect.poll(() => page.evaluate(wordsOnSheet)).toEqual([]);
});

// The words and the viewing key go into the page for the printer. A browser
// that never says the job is over would keep them there, so the screen must
// not be showing them meanwhile.
test('during a print job the words and the viewing key are in the page but not painted on screen', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));

  const words = page.locator('.sheet .words .w-real');
  const key = page.locator('.sheet .vk-qr svg:not(.vk-mask)');
  await expect(words).toHaveCount(24);
  await expect(key).toHaveCount(1);
  for (const index of [0, 11, 23]) await expect(words.nth(index)).toBeHidden();
  await expect(key).toBeHidden();

  // What the printer gets has them.
  await page.emulateMedia({ media: 'print' });
  for (const index of [0, 11, 23]) await expect(words.nth(index)).toBeVisible();
  await expect(key).toBeVisible();

  // The print style going away is not the end of the job: a browser drops
  // it after each preview, with the dialog still open.
  await page.emulateMedia({ media: null });
  await expect(words).toHaveCount(24);
  await expect(key).toHaveCount(1);

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(words).toHaveCount(0);
  await expect(key).toHaveCount(0);
});

// The viewing key shows the balance and the whole history. It is printed,
// inside the fold; it is never on the screen.
test('the viewing key QR is in the page for the print job only', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);
  await expect(page.getByRole('img', { name: /Viewing key, hidden on screen/ })).toBeVisible();

  // Asking to copy the phrase by hand is not asking to see the viewing key.
  await page.getByRole('button', { name: 'No printer? Copy by hand' }).click();
  await expect(page.getByTestId('hand-copy').locator('li')).toHaveCount(24);
  expect(await page.evaluate(viewingKeyOnPage)).toBe(false);
  await page.getByRole('button', { name: 'Hide the phrase' }).click();

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const duringPrint = await page.evaluate(viewingKeyOnPage);
  expect(duringPrint).toBe(true);
  // On the inside panel, and nowhere on the outside one.
  expect(await page.locator('.sheet .pc .vk-qr svg:not(.vk-mask)').count()).toBe(1);
  expect(await page.locator('.sheet .pa svg[aria-label*="iewing"]').count()).toBe(0);

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect.poll(() => page.evaluate(viewingKeyOnPage)).toBe(false);
});

test('the viewing key is never written out as text, on screen or in print', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  const sheetText = () => document.querySelector('.sheet').textContent;

  expect(await page.evaluate(sheetText)).not.toMatch(/uview1/);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  expect(await page.evaluate(sheetText)).not.toMatch(/uview1/);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
});

// Some browsers print without firing beforeprint. The words are then still
// hidden, and the paper must say so instead of passing for a wallet.
test('a sheet printed without its words says that the print failed', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  const warning = page.getByTestId('sheet-print-failed');

  await expect(warning).toBeHidden();

  // Print layout, with no beforeprint.
  await page.emulateMedia({ media: 'print' });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('The print failed');
  await expect(warning).toContainText('Do not use this wallet');
  // Over the word grid, where the eye goes.
  const over = await page.evaluate(() => {
    const a = document.querySelector('.sheet .print-fail').getBoundingClientRect();
    const b = document.querySelector('.sheet .words').getBoundingClientRect();
    return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top && a.bottom <= b.bottom;
  });
  expect(over).toBe(true);

  // A print job that does tell the page: the words are in, the warning is gone.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect(warning).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });
});

for (const [language, path, phrase] of [
  ['English', '/', 'Recovery phrase'],
  ['Portuguese', '/?lang=pt-BR', 'Frase de recuperação'],
]) {
  test(`nothing on the printed sheet is cut or overlaps, with a real wallet, in ${language}`, async ({ page }) => {
    await generateWallet(page, 0, path);
    await waitForSheet(page);
    await expect(page.locator('.sheet .pb .p-title')).toHaveText(phrase);

    await enterPrint(page);
    // A real Ironwood address: 106 characters, four lines of four groups.
    const address = await page.locator('.sheet .addr span').allTextContents();
    expect(address.join('')).toMatch(/^u1[0-9a-z]{104}$/);
    expect(await page.evaluate(wordsOnSheet)).toHaveLength(24);
    expect(await page.evaluate(layoutProblems)).toEqual([]);
    await leavePrint(page);
  });
}

test("the site's security policy blocks nothing the sheet needs", async ({ page }) => {
  await page.addInitScript(() => {
    window.__blocked = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__blocked.push(`${event.violatedDirective}: ${event.blockedURI || event.sourceFile || 'inline'}`);
    });
  });
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await generateWallet(page);
  await waitForSheet(page);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  expect(await page.evaluate(() => window.__blocked)).toEqual([]);
  expect(errors).toEqual([]);
  // Colours arrive through the stylesheet: the Zcash mark is its yellow,
  // the paper is the paper tone.
  expect(await page.locator('.sheet .zcash-mark path').evaluate((node) => getComputedStyle(node).fill)).toBe(
    'rgb(244, 183, 40)'
  );
  expect(await page.locator('.sheet .panel').first().evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
    'rgb(251, 247, 238)'
  );
});

test('the official Zcash mark sits in the middle of the seal', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  const offset = await page.evaluate(() => {
    const seal = document.querySelector('.sheet .seal').getBoundingClientRect();
    const mark = document.querySelector('.sheet .zcash-mark').getBoundingClientRect();
    return {
      x: Math.abs(seal.left + seal.width / 2 - (mark.left + mark.width / 2)),
      y: Math.abs(seal.top + seal.height / 2 - (mark.top + mark.height / 2)),
      ratio: mark.width / seal.width,
    };
  });
  expect(offset.x).toBeLessThan(0.6);
  expect(offset.y).toBeLessThan(0.6);
  expect(offset.ratio).toBeCloseTo(14.4 / 62, 2);
});

test('on a wide screen the sheet is a miniature that keeps the shape of the paper', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);

  const fit = await page.evaluate(() => {
    const frame = document.querySelector('.sheet-frame').getBoundingClientRect();
    const sheet = document.querySelector('.sheet').getBoundingClientRect();
    const bench = document.querySelector('.bench').getBoundingClientRect();
    return {
      inBench: frame.left >= bench.left - 1 && frame.right <= bench.right + 1,
      sameWidth: Math.abs(sheet.width - frame.width) < 1,
      ratio: frame.height / frame.width,
    };
  });
  expect(fit.inBench).toBe(true);
  expect(fit.sameWidth).toBe(true);
  expect(fit.ratio).toBeCloseTo(297 / 210, 2);
});

test('the page around the sheet does not go to the printer', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await page.emulateMedia({ media: 'print' });

  for (const selector of ['.nav', '.desk', 'footer', '.band']) {
    await expect(page.locator(selector).first()).toBeHidden();
  }
  await expect(page.locator('.sheet')).toBeVisible();
  // No shadow and no rounded frame on paper.
  const frame = await page.locator('.sheet-frame').evaluate((node) => {
    const style = getComputedStyle(node);
    const box = node.getBoundingClientRect();
    return { shadow: style.boxShadow, left: Math.round(box.left), top: Math.round(box.top) };
  });
  expect(frame).toEqual({ shadow: 'none', left: 0, top: 0 });
  await page.emulateMedia({ media: 'screen' });
});