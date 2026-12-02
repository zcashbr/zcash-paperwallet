// What the end-to-end tests share: walking the steps of the page, and
// reading the sheet. The tests run in English.
const { expect } = require('@playwright/test');

const heading = (page, name) => page.getByRole('heading', { name });

// Opens the page and waits for the preparation screen.
async function openPage(page, path = '/') {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

// From the preparation to the generate step. By position, not by name, so
// that it works in any language: the preparation has one button.
async function startGenerating(page) {
  await page.locator('.step .actions .btn').click();
  await expect(page.locator('#h-1')).toBeVisible();
}

// Moves the pointer until the wallet exists and the print step is on.
// The page is already on the generate step and needs no network.
async function moveUntilWallet(page, shift = 0) {
  const ready = page.locator('#h-2');
  for (let lap = 0; lap < 60 && !(await ready.isVisible()); lap++) {
    await page.mouse.move(200 + shift + ((lap * 137) % 800), 150 + ((lap * 91) % 500), {
      steps: 40,
    });
  }
  await expect(ready).toBeVisible();
}

// The whole way to a wallet made with the pointer: the print step is on.
async function generateWallet(page, shift = 0, path = '/') {
  await openPage(page, path);
  await startGenerating(page);
  await moveUntilWallet(page, shift);
}

// The sheet is on the page and has been scaled to the width it has.
async function waitForSheet(page) {
  await expect(page.locator('.sheet').first()).toBeVisible();
  await page.waitForFunction(() => {
    const frame = document.querySelector('.sheet-frame');
    return frame && frame.style.getPropertyValue('--sheet-scale') !== '';
  });
}

// Opens the list for copying by hand, reads the 24 words and closes it.
// The only way to see the words on screen; the tests use it to learn them.
async function readWordsByHand(page) {
  await page.getByRole('button', { name: 'No printer? Copy by hand' }).click();
  const words = await page
    .getByTestId('hand-copy')
    .locator('li')
    .evaluateAll((items) => items.map((item) => item.lastChild.textContent));
  await page.getByRole('button', { name: 'Hide the phrase' }).click();
  await expect(page.getByTestId('hand-copy')).toHaveCount(0);
  return words;
}

// From the print step to the check step, with the print dialog replaced by
// a function that does nothing.
async function printToCheck(page) {
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect(heading(page, 'Check your paper.')).toBeVisible();
}

// The positions the page asks for, 1 based, read from the three labels.
const askedPositions = (page) =>
  page
    .locator('.verify label span')
    .evaluateAll((spans) => spans.map((span) => Number(/\d+/.exec(span.textContent)[0])));

// Types the three words asked for, taken from `words`, and submits.
async function answerCheck(page, words) {
  const positions = await askedPositions(page);
  for (let k = 0; k < 3; k++) {
    await page.locator(`#v${k + 1}`).fill(words[positions[k] - 1]);
  }
  await page.getByRole('button', { name: 'Check', exact: true }).click();
}

// Runs in the page: the words the sheet holds right now, in order.
// Empty while the phrase is hidden.
const wordsOnSheet = () =>
  Array.from(document.querySelectorAll('.sheet .words .w-real'))
    .map((node) => node.textContent)
    .filter(Boolean);

// Runs in the page: whether the viewing key QR is anywhere in it.
const viewingKeyOnPage = () =>
  document.querySelectorAll('.sheet .vk-qr svg:not(.vk-mask)').length > 0;

// Runs in the page: the address on the sheet, whole.
const addressOnSheet = () =>
  Array.from(document.querySelectorAll('.sheet .addr span'))
    .map((node) => node.textContent)
    .join('');

// How many pages a PDF has, read from its page objects.
const pdfPageCount = (buffer) => (buffer.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;

module.exports = {
  addressOnSheet,
  answerCheck,
  askedPositions,
  generateWallet,
  heading,
  moveUntilWallet,
  openPage,
  pdfPageCount,
  printToCheck,
  readWordsByHand,
  startGenerating,
  viewingKeyOnPage,
  waitForSheet,
  wordsOnSheet,
};
