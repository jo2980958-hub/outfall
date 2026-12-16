// Every screen at phone, tablet and desktop widths, light and dark: renders, no console
// errors, no axe violations (WCAG 2.1 A and AA).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SCREENS = [
  { name: 'permits', query: 'module=outfall-home', ready: 'Find your permit' },
  { name: 'all-permits', query: 'module=outfall-home', all: true, ready: 'permits are close to an EPA flag' },
  { name: 'permit-detail', query: 'module=outfall-home', all: true, open: 'Milford City WWTP', ready: 'Every monthly limit, last six months' },
  { name: 'examples', query: 'module=outfall-home', examples: true, ready: 'Three real permits' },
  { name: 'accuracy', query: 'module=outfall-home', drawer: true, ready: 'Outfall warned ahead of' },
  { name: 'seed-progress', query: 'module=outfall-home&seed=loading', ready: 'Loading EPA’s records' },
  { name: 'panel-report-refused', query: 'module=outfall-panel&item=report', ready: 'things block sign-off' },
  { name: 'panel-report-signed', query: 'module=outfall-panel&item=report-signed', ready: 'Signed off by Janet O' },
  { name: 'panel-outfall', query: 'module=outfall-panel&item=outfall', ready: 'Open in Outfall' },
  { name: 'panel-over', query: 'module=outfall-panel&item=over', ready: 'times the limit' },
  { name: 'panel-24h', query: 'module=outfall-panel&item=24h', ready: 'Date the permitting authority was phoned' },
  { name: 'glance', query: 'module=outfall-glance&item=outfall', ready: '1 bad month away' },
  { name: 'rule-book', query: 'module=outfall-admin', ready: 'Outfall rule book' },
];
const WIDTHS = [375, 768, 1280, 1440];
const THEMES = ['light', 'dark'];

for (const s of SCREENS) {
  for (const w of WIDTHS) {
    for (const theme of THEMES) {
      test(`${s.name} @${w} ${theme}`, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(`/?${s.query}&theme=${theme}`);
        if (s.tab) await page.getByRole('tab', { name: s.tab }).click();
        if (s.all) await page.getByRole('radio', { name: /^All/ }).click();
        if (s.open) await page.getByRole('button', { name: new RegExp(s.open) }).first().click();
        if (s.drawer) await page.getByRole('button', { name: 'How accurate is this?' }).click();
        if (s.examples) { await page.getByRole('button', { name: 'How accurate is this?' }).click(); await page.getByRole('dialog').getByRole('button', { name: /See three worked examples/ }).click(); }
        await expect(page.getByText(s.ready, { exact: false }).first()).toBeVisible();
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        const summary = axe.violations.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target})`);
        expect(summary, summary.join('\n')).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, 'no sideways scroll of the page').toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      });
    }
  }
}
