// What moves on the page: the gold molecules of the first steps, drawn with
// WebGL, and the sheet that folds itself on the last one. Each has a still
// way, for reduced motion, and the molecules one for browsers without WebGL.
const { test, expect } = require('@playwright/test');
const { PNG } = require('pngjs');
const { answerCheck, heading, printToCheck, readWordsByHand } = require('./helpers');

async function toGenerate(page) {
  await page.goto('/');
  await page.locator('.step .actions .btn').click();
  await expect(page.locator('#h-1')).toBeVisible();
}

// How much of a picture is gold: warm, bright pixels.
function goldShare(png) {
  const { data, width, height } = PNG.sync.read(png);
  let gold = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 120 && r > b + 50 && g > b + 20) gold++;
  }
  return gold / (width * height);
}

test.describe('the molecules', () => {
  test('are drawn with WebGL, and melt into the shield before the sheet comes in', async ({ page }) => {
    await toGenerate(page);
    expect(await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl')))).toBe(true);
    // Drawn: no picture in the stage, gold on the screen around it.
    await expect(page.locator('.stage svg.shield-art')).toHaveCount(0);
    await expect.poll(async () => goldShare(await page.locator('.stage').screenshot())).toBeGreaterThan(0.03);
    // A backdrop: nothing for readers, nothing in the way of the pointer.
    await expect(page.locator('.molecules')).toHaveAttribute('aria-hidden', 'true');
    expect(await page.locator('.molecules').evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');

    const started = Date.now();
    await page.getByRole('button', { name: 'Generate now' }).click();
    // The wallet is made; the shield forms first.
    await expect(page.getByRole('button', { name: 'Generate now' })).toBeDisabled();
    await expect(heading(page, 'Move to mix.')).toBeVisible();
    await expect(heading(page, 'Ready to print.')).toBeVisible({ timeout: 6000 });
    expect(Date.now() - started).toBeGreaterThan(1000);
    // Gone with the step.
    await expect(page.locator('.molecules')).toHaveCount(0);
  });

  test('a lost WebGL context leaves the shield as a picture, and no canvas over the page', async ({ page }) => {
    await toGenerate(page);
    await expect(page.locator('.stage svg.shield-art')).toHaveCount(0);
    // What a reset of the graphics card does to the page.
    await page.evaluate(() => document.querySelector('.molecules canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
    await expect(page.locator('.stage svg.shield-art')).toBeVisible();
    await expect(page.locator('.molecules canvas')).toBeHidden();
    // The page keeps its own background.
    const corner = PNG.sync.read(await page.screenshot({ clip: { x: 5, y: 700, width: 20, height: 20 } }));
    expect(corner.data[0]).toBeLessThan(60);
    const started = Date.now();
    await page.getByRole('button', { name: 'Generate now' }).click();
    await expect(heading(page, 'Ready to print.')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('without WebGL the shield is a picture, and the wallet does not wait', async ({ page }) => {
    await page.addInitScript(() => {
      delete window.WebGLRenderingContext;
      delete window.WebGL2RenderingContext;
    });
    await toGenerate(page);
    await expect(page.getByRole('img', { name: 'The Zcash shield' }).locator('svg.shield-art')).toBeVisible();
    const started = Date.now();
    await page.getByRole('button', { name: 'Generate now' }).click();
    await expect(heading(page, 'Ready to print.')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('with reduced motion the shield is made at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toGenerate(page);
    const started = Date.now();
    await page.getByRole('button', { name: 'Generate now' }).click();
    await expect(heading(page, 'Ready to print.')).toBeVisible();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

// The sheet's own animation on the last step, read at any moment of its
// 14 seconds by setting the clock of every animation on the page.
async function toSeal(page) {
  await toGenerate(page);
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect(heading(page, 'Ready to print.')).toBeVisible({ timeout: 6000 });
  const words = await readWordsByHand(page);
  await printToCheck(page);
  await answerCheck(page, words);
  await expect(heading(page, 'Fold and seal.')).toBeVisible();
}

const at = (page, share) =>
  page.evaluate((share) => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = share * 14000;
    }
    const sheet = document.querySelector('.sheet-frame.is-folding .sheet');
    const style = getComputedStyle(sheet);
    const parts = [...document.querySelectorAll('.is-folding .panel, .is-folding .leaf-back')].map((node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
    });
    const nav = document.querySelector('.nav').getBoundingClientRect();
    const bench = document.querySelector('.bench').getBoundingClientRect();
    return {
      fold1: parseFloat(style.getPropertyValue('--fold-1')),
      fold2: parseFloat(style.getPropertyValue('--fold-2')),
      opacity: parseFloat(getComputedStyle(document.querySelector('.sheet-frame')).opacity),
      parts,
      nav: nav.bottom,
      bench: { left: bench.left, right: bench.right },
      height: window.innerHeight,
    };
  }, share);

test.describe('the fold', () => {
  test('stays in view and inside its column the whole loop', async ({ page }) => {
    await toSeal(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    for (let share = 0; share < 1; share += 0.02) {
      const state = await at(page, share);
      for (const part of state.parts) {
        expect([share, part.left >= state.bench.left - 1, part.right <= state.bench.right + 1]).toEqual([share, true, true]);
        expect([share, part.top >= state.nav - 1, part.bottom <= state.height + 1]).toEqual([share, true, true]);
      }
    }
  });

  test('folds in, turns round, and starts again flat: it never unfolds on screen', async ({ page }) => {
    await toSeal(page);
    const folded = await at(page, 0.8);
    expect([folded.fold1, folded.fold2]).toEqual([-180, 180]);
    for (let share = 0.5; share < 1; share += 0.005) {
      const state = await at(page, share);
      // Between folded and flat it is only ever on its way in, never out.
      const half = state.fold1 > -179.9 && state.fold1 < -0.1;
      expect([share, half && state.opacity > 0.01]).toEqual([share, false]);
    }
    const flat = await at(page, 0.99);
    expect([flat.fold1, flat.fold2]).toEqual([0, 0]);
  });

  test('lights each step while the sheet does it', async ({ page }) => {
    await toSeal(page);
    const lit = async (share) => {
      await at(page, share);
      return page.evaluate(() =>
        [...document.querySelectorAll('.foldsteps li')].map((li) => getComputedStyle(li, '::before').backgroundColor === 'rgb(244, 183, 40)')
      );
    };
    expect(await lit(0.15)).toEqual([true, false, false]);
    expect(await lit(0.4)).toEqual([false, true, false]);
    expect(await lit(0.7)).toEqual([false, false, true]);
  });

  test('stops and goes on with its button', async ({ page }) => {
    await toSeal(page);
    const states = () => page.evaluate(() => [...new Set(document.getAnimations().map((animation) => animation.playState))]);
    expect(await states()).toEqual(['running']);
    await page.getByRole('button', { name: 'Pause the fold' }).click();
    await expect.poll(states).toEqual(['paused']);
    await page.getByRole('button', { name: 'Play the fold' }).click();
    await expect.poll(states).toEqual(['running']);
  });

  test('with reduced motion the sheet is shown folded, taped and still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toSeal(page);
    const state = await page.evaluate(() => {
      const sheet = document.querySelector('.sheet-frame.is-folding .sheet');
      const style = getComputedStyle(sheet);
      return {
        animations: document.getAnimations().length,
        fold: [style.getPropertyValue('--fold-1'), style.getPropertyValue('--fold-2')],
        tape: style.getPropertyValue('--tape'),
      };
    });
    expect(state).toEqual({ animations: 0, fold: ['-180deg', '180deg'], tape: '1' });
    await expect(page.getByRole('button', { name: 'Pause the fold' })).toBeHidden();
  });

  test('prints flat: no turn, no blank backs, no tape', async ({ page }) => {
    await toSeal(page);
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => ({
      turned: [...document.querySelectorAll('.sheet .panel')].map((panel) => getComputedStyle(panel).transform),
      extra: [...document.querySelectorAll('.sheet .leaf-back, .sheet .tapes')].map((node) => getComputedStyle(node).display),
      sheet: getComputedStyle(document.querySelector('.sheet')).transform,
    }));
    expect(printed).toEqual({ turned: ['none', 'none', 'none'], extra: ['none', 'none', 'none', 'none'], sheet: 'none' });
  });
});