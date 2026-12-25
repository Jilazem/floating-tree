import { test, expect } from '@playwright/test';

// The visual gate. The node suite grades structure; this grades the default view.
// Run it while the dev server is up: npm run smoke   (FT_URL overrides the default URL)
const URL = process.env.FT_URL || 'http://localhost:5173';

test('default view shows sky, canopy and trunk, with zero errors', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);                          // loader fades, frames render
  const shot = await page.screenshot({ type: 'png' });

  const stats = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data;
    const px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const green = ([r, gg, b]) => gg > r + 12 && gg > b + 12;
    const brown = ([r, gg, b]) => r > b + 18 && r >= gg - 6 && r > 35 && r < 190;
    const frac = (x0, x1, y0, y1, fn) => {
      let n = 0, k = 0;
      for (let y = Math.floor(y0 * H); y < y1 * H; y += 4)
        for (let x = Math.floor(x0 * W); x < x1 * W; x += 4) { n++; if (fn(px(x, y))) k++; }
      return k / n;
    };
    const seen = new Set();
    for (let y = 0; y < H; y += 6) for (let x = 0; x < W; x += 6) {
      const [r, gg, b] = px(x, y); seen.add(((r >> 3) << 10) | ((gg >> 3) << 5) | (b >> 3));
    }
    return {
      skyTopGreen: frac(0.30, 1.0, 0.0, 0.10, green),       // top band, clear of the UI panel on the left
      skyTopBrown: frac(0.30, 1.0, 0.0, 0.10, brown),
      canopyGreen: frac(0.30, 0.70, 0.15, 0.50, green),
      trunkBrown:  frac(0.40, 0.60, 0.50, 0.80, brown),
      colours: seen.size,
    };
  }, shot.toString('base64'));

  console.log('visual gate', JSON.stringify(stats));
  expect(errors, errors.join('\n')).toHaveLength(0);
  expect(stats.skyTopGreen, 'sky band is green: camera inside the grass or crown').toBeLessThan(0.15);
  expect(stats.skyTopBrown, 'sky band is brown: camera inside or under the rock').toBeLessThan(0.15);
  expect(stats.canopyGreen, 'no canopy in the upper middle of the default view').toBeGreaterThan(0.10);
  expect(stats.trunkBrown, 'no trunk or rock in the lower middle of the default view').toBeGreaterThan(0.03);
  expect(stats.colours, 'the frame is nearly flat colour').toBeGreaterThan(150);
});
