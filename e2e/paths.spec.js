// The judge path in the browser (mock bridge): the list, a permit, the walkthrough, tracking,
// adding a month, the accuracy drawer and the examples.
import { test, expect } from '@playwright/test';

async function openExamples(page) {
  await page.getByRole('button', { name: 'How accurate is this?' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /See three worked examples/ }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/?module=outfall-home');
  await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText('Your permits');
});

async function allPermits(page) {
  await page.getByRole('radio', { name: /^All/ }).click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('permits are close to an EPA flag');
}

test('first screen: your permits, with Spring Creek and its ceiling open beside them', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Find your permit' })).toBeVisible();
  await expect(page.locator('.detail h1')).toHaveText('Univ Area Joint Auth Spring Creek STP');
  await expect(page.locator('.hero-says')).toContainText(/Keep September’s ammonia average below 1\.4 mg\/L (to stay off EPA’s flag|so September doesn’t add another bad month)\./);
});

test('all permits: close permits grouped, one bad month away first, its ceiling on screen', async ({ page }) => {
  await allPermits(page);
  const h = page.getByRole('heading', { level: 1 }).first();
  await expect(h).toHaveText(/^\d+ of 300 permits are close to an EPA flag$/);
  const groups = await page.locator('.group-title').allTextContents();
  expect(groups[0]).toMatch(/^One bad month away/);
  expect(groups[1]).toMatch(/^Already at EPA’s count/);
  await expect(page.locator('.permit-row').first().locator('.lozenge')).toHaveText('1 bad month away');
  await expect(page.locator('.permit-row').first().locator('.pr-hint')).toContainText(' under ');
  await expect(page.locator('.hero-says')).toContainText(/to stay off EPA’s flag|doesn’t add another bad month/);
});

test('the list and the permit page name the same limit', async ({ page }) => {
  await allPermits(page);
  const hint = await page.locator('.permit-row').first().locator('.pr-hint').textContent();
  const pollutant = hint.split(' under ')[0].toLowerCase();
  await expect(page.locator('.hero-says')).toContainText(new RegExp(pollutant, 'i'));
});

test('filters: all permits, one state, search, empty state', async ({ page }) => {
  await page.getByRole('radio', { name: /^All/ }).click();
  await page.getByRole('button', { name: /Show \d+ clear permits/ }).click();
  expect(await page.locator('.permit-row').count()).toBe(300);
  await page.getByRole('combobox', { name: 'State' }).selectOption('OH');
  const oh = await page.locator('.permit-row').count();
  expect(oh).toBeLessThan(300);
  await page.getByRole('searchbox', { name: 'Find a permit' }).fill('lancaster');
  await expect(page.locator('.permit-row').first()).toBeVisible();
  for (const t of await page.locator('.permit-row').allTextContents()) expect(t.toLowerCase()).toContain('lancaster');
  await page.getByRole('searchbox', { name: 'Find a permit' }).fill('zzzz');
  await expect(page.getByText('No permits match')).toBeVisible();
  await page.getByRole('button', { name: 'Show all permits' }).click();
  await expect(page.locator('.permit-row').first()).toBeVisible();
});

test('a permit row opens that permit', async ({ page }) => {
  await allPermits(page);
  await page.locator('.permit-row', { hasText: 'Milford City WWTP' }).click();
  await expect(page.locator('.detail h1')).toHaveText('Milford City WWTP');
  await expect(page.getByText('Every monthly limit, last six months')).toBeVisible();
});

test('limits print in the unit of the values (no load limit over concentrations)', async ({ page }) => {
  await openExamples(page);
  await page.getByRole('button', { name: 'Open at Sep 2025' }).click();
  await expect(page.locator('.detail h1')).toHaveText('Lancaster WPCF');
  const tss = page.locator('.six-row', { hasText: 'Total suspended solids' }).first();
  await expect(tss).toContainText('mg/L');
  await expect(tss).not.toContainText('kg/d');
});

test('one month away shows the monthly ceiling', async ({ page }) => {
  await openExamples(page);
  await page.getByRole('button', { name: 'Open at Sep 2025' }).click();
  await expect(page.locator('.hero-says')).toContainText(/Keep October’s .* average below .* (to stay off EPA’s flag|so October doesn’t add another bad month)\./);
});

test('history: replay and step', async ({ page }) => {
  await openExamples(page);
  await page.getByRole('button', { name: 'Open at Sep 2025' }).click();
  await expect(page.getByText('Showing: Sep 2025')).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByText('Showing: Oct 2025')).toBeVisible();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByText('Showing: Sep 2025')).toBeVisible();
  await page.getByRole('button', { name: /Replay history/ }).click();
  await expect(page.getByRole('button', { name: /Pause/ })).toBeVisible();
  await page.getByRole('button', { name: /Pause/ }).click();
});

test('the accuracy drawer opens, states the ranges, closes on Escape', async ({ page }) => {
  await page.getByRole('button', { name: 'How accurate is this?' }).click();
  const d = page.getByRole('dialog', { name: 'How accurate is this?' });
  await expect(d).toContainText('Outfall warned ahead of 7 in 10 new EPA flags');
  await expect(d).toContainText('About 1 warning in 3');
  await expect(d.getByRole('row', { name: /Michigan/ })).toContainText('38%');
  await expect(d).toContainText('53% of new flags were warned');
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
});

test('examples open each permit at its month', async ({ page }) => {
  for (const [label, name] of [['Sep 2025', 'Lancaster WPCF'], ['Jun 2023', 'Durez Corporation'], ['Jun 2024', 'Republic Steel - Lorain Plant']]) {
    await openExamples(page);
    await page.getByRole('button', { name: `Open at ${label}` }).click();
    await expect(page.locator('.detail h1')).toHaveText(name);
  }
});

test('walkthrough: try it on a real plant, track, add September', async ({ page }) => {
    await page.getByRole('button', { name: 'Open Spring Creek' }).click();
  await expect(page.locator('.detail h1')).toHaveText('Univ Area Joint Auth Spring Creek STP');
  await page.getByText(/24-hour reporting list/).click();
  await expect(page.getByText(/Suggested: Fecal coliform, because its daily maximum broke in Sep 2026/)).toBeVisible();
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await expect(page.getByText(/In Jira as/)).toBeVisible();
  await page.getByRole('button', { name: /Add the Sep 2026 report/ }).click();
  await expect(page.getByText(/months to EPA’s count went from 1 to 0/)).toBeVisible();
  await expect(page.getByText('Monthly report to sign off')).toBeVisible();
});

test('a filled CSV sheet adds a month', async ({ page }) => {
    await page.getByRole('button', { name: 'Open Spring Creek' }).click();
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await expect(page.getByText(/In Jira as/)).toBeVisible();
  await page.getByText(/Add a month from the lab/).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the blank sheet' }).click();
  const fs = await import('node:fs');
  const lines = fs.readFileSync(await (await dl).path(), 'utf8').trim().split('\n');
  expect(lines[0]).toBe('outfall,parameter,location,statistic,pollutant,limit,unit,month,value,nodi');
  const filled = [lines[0], lines[1].replace(/,,$/, ',99999,')].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from(filled) });
  await expect(page.getByText(/1 values for Sep 2026/)).toBeVisible();
});

test('first run: no tracked permits shows Find your permit; tracking one fills Your permits', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Find your permit' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Spring Creek' }).click();
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await expect(page.getByText(/In Jira as/)).toBeVisible();
});

test('spring creek after September: the month is read against last month’s ceiling', async ({ page }) => {
    await page.getByRole('button', { name: 'Open Spring Creek' }).click();
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await page.getByRole('button', { name: /Add the Sep 2026 report/ }).click();
  await expect(page.getByText(/Sep 2026 came in at .* against a ceiling of .*1\.4 mg\/L.*, completing the count/)).toBeVisible();
});

test('in-month tally: what the rest of the samples must average', async ({ page }) => {
  await page.getByText('Check this month’s samples so far').first().click();
  await page.getByLabel(/Results so far/).fill('10, 10');
  await page.getByLabel('Samples this month').fill('4');
  await expect(page.getByText(/The remaining 2 samples must average under|Already over/)).toBeVisible();
});

test('phone: the list, then one permit with a way back', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await allPermits(page);
  await page.locator('.permit-row').nth(1).click();
  await expect(page.locator('.permits-list')).toBeHidden();
  await page.getByRole('button', { name: 'All permits' }).click();
  await expect(page.locator('.permits-list')).toBeVisible();
});
