const { test, expect } = require('@playwright/test');
const { ORIGIN } = require('./origin');

// The same four faces as FONT_FACES in src/design/fonts.js.
const FACES = ['400 Sora', '600 Sora', '400 JetBrains Mono', '500 JetBrains Mono'];

const loadedFaces = () =>
  document.fonts.ready.then(() =>
    [...document.fonts]
      .filter((face) => face.status === 'loaded')
      .map((face) => `${face.weight} ${face.family.replace(/["']/g, '')}`)
      .sort()
  );

test('the typefaces come from the site itself', async ({ page }) => {
  const fonts = [];
  const elsewhere = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fonts.push(request.url());
    if (!request.url().startsWith(ORIGIN)) elsewhere.push(request.url());
  });

  await page.goto('/');
  await page.waitForLoadState('networkidle');

  expect(fonts).toHaveLength(FACES.length);
  // Vite names them /static/<name>-<hash>.woff2.
  for (const url of fonts) expect(url).toMatch(/\/static\/[a-z-]+-latin-\d+-normal-[A-Za-z0-9_-]+\.woff2$/);
  expect(elsewhere).toEqual([]);
  expect(await page.evaluate(loadedFaces)).toEqual([...FACES].sort());
});

test('font files are served with a font type', async ({ page, request }) => {
  const fonts = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'font') fonts.push(r.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  for (const url of fonts) {
    const response = await request.get(url);
    expect(response.headers()['content-type']).toBe('font/woff2');
  }
});

// Someone careful switches the network off before generating. A typeface
// first needed at that point, by the printed sheet for example, must
// already be in memory.
test('every typeface is in memory when the network goes away, and none is asked for later', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(loadedFaces)).toEqual([...FACES].sort());

  const later = [];
  page.on('request', (request) => later.push(request.url()));
  await context.setOffline(true);

  // Text in a weight nothing on the page used so far.
  const widths = await page.evaluate(async () => {
    const probe = document.createElement('span');
    probe.textContent = 'specimen 0123456789';
    probe.style.cssText = 'position:absolute; visibility:hidden; white-space:nowrap; font-size:40px';
    document.body.appendChild(probe);
    const measure = async (family) => {
      probe.style.font = `500 40px ${family}`;
      await document.fonts.ready;
      return probe.getBoundingClientRect().width;
    };
    const result = { mono: await measure('"JetBrains Mono", monospace'), fallback: await measure('monospace') };
    probe.remove();
    return result;
  });

  // Drawn with the site's typeface, not with what the system falls back to.
  expect(widths.mono).not.toBe(widths.fallback);
  expect(later).toEqual([]);
});
