const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { answerCheck, generateWallet, heading, printToCheck, readWordsByHand } = require('./helpers');

const EXPECTED = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; " +
    "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; " +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), display-capture=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

// Records every CSP violation the page reports, from the first script on.
async function recordViolations(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
}

const violations = (page) => page.evaluate(() => window.__cspViolations);

test('every response carries the security headers from vercel.json', async ({ request }) => {
  for (const url of ['/', '/about', '/static/does-not-exist.js', '/manifest.json']) {
    const headers = (await request.get(url)).headers();
    for (const [name, value] of Object.entries(EXPECTED)) {
      expect(headers[name], `${name} on ${url}`).toBe(value);
    }
  }
});

// A browser that translates the page sends its text to a translation service.
test('the served page asks browsers not to translate it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  await expect(page.locator('meta[name="google"]')).toHaveAttribute('content', 'notranslate');
});

test('a missing build asset is a 404, as on the live site', async ({ request }) => {
  expect((await request.get('/static/does-not-exist.js')).status()).toBe(404);
  expect((await request.get('/about')).status()).toBe(200);
});

// Headers declared by a vercel.json for every path, in either syntax.
function declaredHeaders(file) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  const found = {};
  for (const rule of config.headers || []) {
    if (rule.source === '/(.*)') {
      rule.headers.forEach(({ key, value }) => { found[key.toLowerCase()] = value; });
    }
  }
  for (const route of config.routes || []) {
    if (route.src === '/(.*)' && route.headers && route.continue) {
      Object.entries(route.headers).forEach(([key, value]) => { found[key.toLowerCase()] = value; });
    }
  }
  return found;
}

// Which file Vercel reads depends on the Root Directory of the project, so
// both carry the headers and neither may drift.
test('both vercel.json files declare exactly the expected headers', () => {
  const appRoot = path.resolve(__dirname, '..', 'vercel.json');
  const repoRoot = path.resolve(__dirname, '..', '..', '..', 'vercel.json');

  expect(declaredHeaders(appRoot)).toEqual(EXPECTED);
  expect(declaredHeaders(repoRoot)).toEqual(EXPECTED);
});

test('the bundle has no inline script or style for the policy to block', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'build', 'index.html'), 'utf8');

  expect(html).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/i);
  expect(html).not.toMatch(/<style/i);
  expect(html).not.toMatch(/\sstyle="/i);
});

// The page fetches the WASM, and connect-src 'self' refuses a data: URL, so
// the build must ship it as a file (see assetsInlineLimit in vite.config.mjs).
test('the WASM ships as a file of its own in /static', () => {
  const dir = path.resolve(__dirname, '..', 'build', 'static');
  const files = fs.readdirSync(dir);
  expect(files.filter((name) => name.endsWith('.wasm'))).toHaveLength(1);
  for (const name of files.filter((file) => file.endsWith('.js'))) {
    expect(fs.readFileSync(path.join(dir, name), 'utf8')).not.toContain('data:application/wasm');
  }
});

test('the whole flow runs under the policy without a single violation', async ({ page }) => {
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await recordViolations(page);

  await generateWallet(page);
  await expect(page.locator('.sheet')).toBeVisible();
  await page.waitForFunction(
    () => document.querySelector('.sheet-frame').style.getPropertyValue('--sheet-scale') !== ''
  );
  // A print job: the words and the viewing key go in and come out.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect(page.locator('.sheet .words .w-real')).toHaveCount(24);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const words = await readWordsByHand(page);
  await page.getByRole('button', { name: 'B&W' }).click();
  await printToCheck(page);
  await answerCheck(page, words);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('pt-BR');
  await page.getByText('Avançado').click();
  await page.getByRole('button', { name: 'Fazer outra carteira' }).click();
  await expect(heading(page, 'Mexa para misturar.')).toBeVisible();

  expect(await violations(page)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('the policy is enforced: inline script and outside requests are blocked', async ({ page }) => {
  // Nothing may leave the machine even if the policy were missing.
  const outside = [];
  await page.route('https://example.com/**', (route) => {
    outside.push(route.request().url());
    return route.abort();
  });
  await recordViolations(page);
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.__inlineRan = true;';
    document.body.appendChild(script);

    let fetchBlocked = false;
    try {
      await fetch('https://example.com/collect');
    } catch (error) {
      fetchBlocked = true;
    }
    return { inlineRan: window.__inlineRan === true, fetchBlocked };
  });

  expect(result).toEqual({ inlineRan: false, fetchBlocked: true });
  expect(outside).toEqual([]);
  const seen = (await violations(page)).join('\n');
  expect(seen).toMatch(/script-src/);
  expect(seen).toMatch(/connect-src https:\/\/example\.com/);
});

// --- The VPS -----------------------------------------------------------------

// On the VPS nginx answers, and it reads none of the vercel.json files. Its
// headers come from one snippet that every block with headers includes.
const NGINX_DIR = path.resolve(__dirname, '..', '..', '..', 'deploy', 'nginx');
const SNIPPET = 'paperwallet-security-headers.conf';
const INCLUDE = new RegExp(`^\\s*include\\s+\\S*${SNIPPET.replace(/\./g, '\\.')};`, 'm');

const withoutComments = (text) => text.replace(/#.*$/gm, '');

function nginxHeaders(file) {
  const found = {};
  const text = withoutComments(fs.readFileSync(file, 'utf8'));
  for (const [, key, value] of text.matchAll(/^\s*add_header\s+([A-Za-z-]+)\s+"([^"]*)"\s+always;/gm)) {
    found[key.toLowerCase()] = value;
  }
  return found;
}

// The blocks of a config whose head matches `head`, each with the text that
// is its own: the blocks nested in it are taken out.
function blocks(text, head) {
  const found = [];
  const opener = new RegExp(`\\b${head}[^{;]*\\{`, 'g');
  let match;
  while ((match = opener.exec(text))) {
    let depth = 1;
    let at = opener.lastIndex;
    while (depth > 0 && at < text.length) {
      if (text[at] === '{') depth += 1;
      if (text[at] === '}') depth -= 1;
      at += 1;
    }
    let own = text.slice(opener.lastIndex, at - 1);
    for (let before = ''; before !== own; ) {
      before = own;
      own = own.replace(/\{[^{}]*\}/g, '');
    }
    found.push({ head: match[0], own });
  }
  return found;
}

test('the nginx snippet sends the same headers as vercel.json, plus HSTS', () => {
  const headers = nginxHeaders(path.join(NGINX_DIR, SNIPPET));
  const { 'strict-transport-security': hsts, ...rest } = headers;

  expect(rest).toEqual(EXPECTED);
  expect(hsts).toMatch(/^max-age=([3-9][0-9]{7}|[1-9][0-9]{8,})(;|$)/);
});

// An add_header in a block drops every add_header it would have inherited,
// so a block with one of its own must include the snippet again.
test('every nginx block with a header of its own includes the snippet', () => {
  const site = withoutComments(fs.readFileSync(path.join(NGINX_DIR, 'paperwallet.conf'), 'utf8'));

  const tls = blocks(site, 'server').filter(({ own }) => /listen\s+[^;]*443/.test(own));
  expect(tls).toHaveLength(1);
  expect(tls[0].own).toMatch(INCLUDE);

  const locations = blocks(site, 'location').filter(({ own }) => /\badd_header\b/.test(own));
  expect(locations.length).toBeGreaterThan(0);
  for (const { head, own } of locations) {
    expect(own, head).toMatch(INCLUDE);
  }
});

// --- The test server ----------------------------------------------------------

test('a malformed path is a 400, and the test server keeps running', async ({ request }) => {
  expect((await request.get('/%E0%A4%A')).status()).toBe(400);
  expect((await request.get('/about')).status()).toBe(200);
});

// "/x/build-probe" starts with "/x/build": a prefix check let it through.
test('the test server serves nothing from a folder next to the build', async ({ request }) => {
  const sibling = path.resolve(__dirname, '..', 'build-probe-e2e');
  fs.mkdirSync(sibling, { recursive: true });
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'outside the build');
  try {
    const response = await request.get('/..%2fbuild-probe-e2e%2fsecret.txt');
    expect(await response.text()).not.toContain('outside the build');
  } finally {
    fs.rmSync(sibling, { recursive: true, force: true });
  }
});
