// Screenshot pages from the mock build for design review.
// Usage: node e2e/shoot.js <baseUrl> <outDir> <name>=<query> ...
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [base, out, ...shots] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox'] });
for (const spec of shots) {
  const name = spec.slice(0, spec.indexOf('='));
  const rest = spec.slice(spec.indexOf('=') + 1);
  const [query, tabName] = rest.split('#');
  for (const [w, h] of (process.env.SIZES ? JSON.parse(process.env.SIZES) : [[1440, 1000], [768, 1000], [375, 900]])) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto(`${base}/?${query}&theme=${theme}`);
      await page.waitForTimeout(1200);
      if (tabName === 'drawer') { await page.getByRole('button', { name: 'How accurate is this?' }).click(); await page.waitForTimeout(800); }
      else if (tabName) { await page.getByRole('tab', { name: tabName }).click(); await page.waitForTimeout(1200); }
      await page.screenshot({ path: `${out}/${name}-${w}-${theme}.png`, fullPage: !process.env.VIEWPORT });
      if (errors.length) console.log(name, w, theme, errors.slice(0, 3));
      await page.close();
    }
  }
}
await browser.close();
