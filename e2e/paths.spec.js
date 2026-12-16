// The judge path, in the browser: strip first, play, scoring, board, casebook, tracking.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/?module=outfall-home');
  await expect(page.getByText('End of Sep 2025')).toBeVisible();
});

test('the first screen is the Lancaster strip, one month from the flag', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lancaster WPCF');
  await expect(page.getByText('One more month far over the limit on Chlorine (residual)')).toBeVisible();
  await expect(page.getByText(/EPA flagged this plant in FY2026 Q1/)).toBeVisible();
  await expect(page.getByText(/for the 3 months before that quarter began/)).toBeVisible();
});

test('next month: October 2025 meets EPA arithmetic', async ({ page }) => {
  await page.getByRole('button', { name: 'Next month →' }).click();
  await expect(page.getByText('End of Oct 2025')).toBeVisible();
  await expect(page.getByText(/EPA's arithmetic is met/)).toBeVisible();
});

test('previous month steps back', async ({ page }) => {
  await page.getByRole('button', { name: '← Previous month' }).click();
  await expect(page.getByText('End of Aug 2025')).toBeVisible();
});

test('play advances the months and pause stops', async ({ page }) => {
  await page.getByRole('button', { name: 'Play the months' }).click();
  await expect(page.getByText('End of Oct 2025')).toBeVisible({ timeout: 4000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play the months' })).toBeVisible();
});

test('a timeline month jumps the strip', async ({ page }) => {
  await page.getByRole('button', { name: /^Jul 2025:/ }).click();
  await expect(page.getByText('End of Jul 2025')).toBeVisible();
});

test('every strip row has six cells', async ({ page }) => {
  const rows = page.locator('.strip-row:not(.strip-row-head)');
  const n = await rows.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) await expect(rows.nth(i).locator('.cell')).toHaveCount(6);
});

test('show all limits expands the table', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Permit' }).selectOption('OH0006769');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Durez Corporation');
  const more = page.getByRole('button', { name: /Show all \d+ limits/ });
  if (await more.count()) {
    await more.click();
    await expect(page.getByRole('button', { name: 'Show the six closest limits' })).toBeVisible();
  }
});

test('against EPA shows the held-out numbers', async ({ page }) => {
  await page.getByRole('tab', { name: 'Against EPA' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('0.75');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('71%');
  await expect(page.getByRole('row', { name: /Five unseen states together/ })).toBeVisible();
  for (const st of ['Missouri', 'Michigan', 'California', 'Illinois', 'Colorado', 'Ohio', 'Pennsylvania']) {
    await expect(page.getByRole('rowheader', { name: st })).toBeVisible();
  }
});

test('board: filters and opening a strip', async ({ page }) => {
  await page.getByRole('tab', { name: 'Board' }).click();
  const near = await page.locator('.board-row').count();
  await page.getByRole('radio', { name: 'All permits' }).click();
  expect(await page.locator('.board-row').count()).toBe(300);
  await page.getByRole('radio', { name: 'Ohio' }).click();
  expect(await page.locator('.board-row').count()).toBeLessThan(300);
  await page.getByRole('radio', { name: 'One month or less' }).click();
  await page.getByRole('radio', { name: 'Both states' }).click();
  expect(await page.locator('.board-row').count()).toBe(near);
  await page.locator('.board-name').first().click();
  await expect(page.getByRole('tab', { name: 'Strip' })).toHaveAttribute('aria-selected', 'true');
});

test('casebook opens each case on the strip at its month', async ({ page }) => {
  for (const [label, name, month] of [['Sep 2025', 'Lancaster WPCF', 'End of Sep 2025'], ['Jun 2023', 'Durez Corporation', 'End of Jun 2023'], ['Jun 2024', 'Republic Steel - Lorain Plant', 'End of Jun 2024']]) {
    await page.getByRole('tab', { name: 'Casebook' }).click();
    await page.getByRole('button', { name: `Open the strip at ${label}` }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByText(month)).toBeVisible();
  }
});

test('track this permit in Jira, then the next report is offered', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Permit' }).selectOption('PA0026239');
  await expect(page.getByRole('heading', { name: 'Track this permit in Jira' })).toBeVisible();
  await page.getByText(/24-hour reporting list/).click();
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await expect(page.getByText(/Tracked in Jira as/)).toBeVisible();
  await page.getByRole('button', { name: /Add the Sep 2026 report/ }).click();
  await expect(page.getByText(/Months to EPA flag went from 1 to 0/)).toBeVisible();
  await expect(page.getByText('Monthly report to sign off')).toBeVisible();
});

test('a filled CSV sheet adds a month', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Permit' }).selectOption('PA0026239');
  await page.getByRole('button', { name: 'Track in Jira' }).click();
  await expect(page.getByText(/Tracked in Jira as/)).toBeVisible();
  await page.getByText(/Add a month from the lab/).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the blank sheet' }).click();
  const sheet = await (await dl).path();
  const fs = await import('node:fs');
  const lines = fs.readFileSync(sheet, 'utf8').trim().split('\n');
  expect(lines[0]).toBe('outfall,parameter,location,statistic,pollutant,limit,unit,month,value,nodi');
  const filled = [lines[0], lines[1].replace(/,,$/, ',99999,')].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from(filled) });
  await expect(page.getByText(/1 values for Sep 2026/)).toBeVisible();
  await expect(page.getByText(/Sep 2026.*added/)).toBeVisible();
});
