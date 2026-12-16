// The Jira half in the browser: the monthly report records every cause and the 24-hour report on
// one screen, the item panels save their own record, and refusals come back in plain words.
import { test, expect } from '@playwright/test';

const open = async (page, item, module = 'outfall-panel') => {
  await page.setViewportSize({ width: 1024, height: 1200 });
  await page.goto(`/?module=${module}&item=${item}`);
};

test('monthly report: lists the month and what blocks sign-off', async ({ page }) => {
  await open(page, 'report');
  await expect(page.getByText('2 things block sign-off')).toBeVisible();
  await expect(page.getByText(/24-hour report on file PA26239-5 has no date phoned, no date the written report went and no reference and is still open/)).toBeVisible();
  await expect(page.getByText('PA26239-3, PA26239-4, PA26239-6 and PA26239-7 have no recorded cause')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Values over a limit (4)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft packet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Certification packet' })).toHaveCount(0);
});

test('monthly report: a cause needs a note, then saves for another item of the month', async ({ page }) => {
  await open(page, 'report');
  const item = page.locator('article', { hasText: 'PA26239-4' });
  await item.getByLabel('Cause', { exact: true }).selectOption('Equipment or power failure');
  await item.getByRole('button', { name: 'Save cause' }).click();
  await expect(item.getByText('Add a short note on what happened')).toBeVisible();
  await item.getByLabel('What happened (one line)').fill('UV disinfection bank lost power overnight');
  await item.getByRole('button', { name: 'Save cause' }).click();
  await expect(item.getByText('Cause recorded')).toBeVisible();
  await expect(page.getByText('PA26239-3, PA26239-6 and PA26239-7 have no recorded cause')).toBeVisible();
});

test('monthly report: the 24-hour record refuses a bad date, then saves', async ({ page }) => {
  await open(page, 'report');
  const rec = page.locator('article', { hasText: 'PA26239-5' });
  await rec.getByLabel('Date the permitting authority was phoned').fill('2026-09-18');
  await rec.getByLabel('Date the written report went').fill('2026-09-15');
  await rec.getByRole('button', { name: 'Save record' }).click();
  await expect(rec.getByText('The written report cannot have gone before the phone call.')).toBeVisible();
  await rec.getByLabel('Date the written report went').fill('2026-09-22');
  await rec.getByLabel('Reference').fill('DEP call log 4471');
  await rec.getByRole('button', { name: 'Save record' }).click();
  await expect(rec.getByText('Close the item')).toBeVisible();
  await expect(page.getByText(/24-hour report on file PA26239-5 is still open/)).toBeVisible();
});

test('signed off: certification packet and Confluence link, record locked', async ({ page }) => {
  await open(page, 'report-signed');
  await expect(page.getByText('Signed off by Janet O on 2026-10-08')).toBeVisible();
  await expect(page.getByRole('link', { name: 'open the page' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save cause' })).toHaveCount(0);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Certification packet' }).click();
  const fs = await import('node:fs');
  const html = fs.readFileSync(await (await dl).path(), 'utf8');
  expect(html).toContain('Chosen by Janet O');
  expect(html).toContain('Reference: DEP call log 4471');
});

test('draft packet download says it is a draft', async ({ page }) => {
  await open(page, 'report');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Draft packet' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/^Draft-packet-/);
  await expect(page.getByText(/Downloaded Draft-packet-/)).toBeVisible();
});

test('over-the-limit item: values and its own cause form', async ({ page }) => {
  await open(page, 'over');
  await expect(page.getByRole('heading', { name: /Over the limit · Ammonia · outfall 001/ })).toBeVisible();
  await expect(page.getByText(/% over/).first()).toBeVisible();
  await page.getByLabel('Cause', { exact: true }).selectOption('Treatment upset');
  await page.getByLabel('What happened (one line)').fill('Nitrification lost after cold snap');
  await page.getByRole('button', { name: 'Save cause' }).click();
  await expect(page.getByText('Cause recorded')).toBeVisible();
});

test('24-hour item: the record on file', async ({ page }) => {
  await open(page, '24h');
  await expect(page.getByRole('heading', { name: /24-hour report on file · Fecal coliform maximum · outfall 001/ })).toBeVisible();
  await expect(page.getByText(/checks that the 24-hour reports for the month are on file before the monthly report is signed/)).toBeVisible();
  await page.getByLabel('Date the permitting authority was phoned').fill('2026-08-30');
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('The date phoned is before Sep 2026, the month of the breach.')).toBeVisible();
});

test('outfall item: months to flag, closest limit and next month’s ceiling', async ({ page }) => {
  await open(page, 'outfall');
  await expect(page.getByText('1 month to flag').first()).toBeVisible();
  await expect(page.getByText('Closest limit')).toBeVisible();
  await expect(page.getByText(/To stay clear in Sep 2026, keep the .* monthly average at outfall 001 (at or below|below) [\d.]+ /)).toBeVisible();
});

test('glance: one line with a lozenge', async ({ page }) => {
  await open(page, 'outfall', 'outfall-glance');
  await expect(page.locator('.glance .lozenge')).toHaveText('1 month to flag');
  await expect(page.getByText('closest limit Ammonia')).toBeVisible();
});
