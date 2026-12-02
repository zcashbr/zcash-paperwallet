// The QR codes are drawn smooth (see qrCode in src/sheet/geometry.js). Here
// a QR reader reads them back from what the browser paints, the way a phone
// camera reads the paper: each must give back exactly what it encodes.
const { test, expect } = require('@playwright/test');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { addressOnSheet, generateWallet, waitForSheet } = require('./helpers');

// A sharp picture, as a phone camera takes of the paper.
test.use({ deviceScaleFactor: 3 });

// Reads the QR in a screenshot. The code has a quiet zone of two modules of
// its own; a white margin around the picture stands for the rest of the
// paper.
function readQr(screenshot) {
  const picture = PNG.sync.read(screenshot);
  const margin = Math.round(picture.width / 4);
  const width = picture.width + margin * 2;
  const height = picture.height + margin * 2;
  const paper = new PNG({ width, height });
  paper.data.fill(255);
  PNG.bitblt(picture, paper, 0, 0, picture.width, picture.height, margin, margin);
  const code = jsQR(new Uint8ClampedArray(paper.data), width, height, { inversionAttempts: 'dontInvert' });
  return code ? code.data : null;
}

test('a QR reader reads the address back from the QR on the sheet', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  const address = await page.evaluate(addressOnSheet);
  expect(address).toMatch(/^u1[0-9a-z]+$/);

  const screenshot = await page.locator('.sheet .pa .qr svg').screenshot();
  expect(readQr(screenshot)).toBe(address);
});

test('the QR of the address also reads back in black and white ink', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await page.getByRole('button', { name: 'B&W' }).click();
  await expect(page.locator('.sheet.mono-ink')).toBeVisible();
  const screenshot = await page.locator('.sheet .pa .qr svg').screenshot();
  expect(readQr(screenshot)).toBe(await page.evaluate(addressOnSheet));
});

// The viewing key QR is in the page during a print job only, and it is the
// densest code on the sheet.
test('a QR reader reads a viewing key back from the printed sheet', async ({ page }) => {
  await generateWallet(page);
  await waitForSheet(page);
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));

  const screenshot = await page.locator('.sheet .pc .vk-qr svg').screenshot();
  const key = readQr(screenshot);

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({ media: 'screen' });
  // Not printed in the report of a failure: it is a test wallet, but a key.
  expect(key === null ? 'unreadable' : /^uview1[0-9a-z]{300,}$/.test(key) ? 'a viewing key' : 'something else').toBe(
    'a viewing key'
  );
});