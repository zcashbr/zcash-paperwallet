const { test, expect } = require('@playwright/test');
const { DEFAULT_PORT, ORIGIN, PORT, readPort } = require('./origin');

test('the port comes from PW_PORT and falls back to the usual one', () => {
  expect(readPort(undefined)).toBe(DEFAULT_PORT);
  expect(readPort('')).toBe(DEFAULT_PORT);
  expect(readPort('4273')).toBe(4273);
  for (const bad of ['80', '0', '70000', '42.5', 'abc', '-1']) {
    expect(() => readPort(bad)).toThrow(/PW_PORT/);
  }
});

test('the tests open the site they serve, on the port they were given', async ({ page, baseURL }) => {
  expect(baseURL).toBe(ORIGIN);
  expect(new URL(ORIGIN).port).toBe(String(PORT));

  const response = await page.goto('/');
  expect(response.url().startsWith(ORIGIN)).toBe(true);
  // Another site answering on the port would have another title.
  await expect(page).toHaveTitle(/Paper Wallet/);
  await expect(page.getByRole('heading', { level: 1, name: 'Keep your ZEC on paper.' })).toBeVisible();
});
