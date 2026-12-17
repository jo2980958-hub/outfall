// The Jira half in the browser: the monthly report as a checklist, item panels that save their own
// record, the outfall panel and the glance.
import { test, expect } from '@playwright/test';

const open = async (page, item, module = 'outfall-panel') => {
  await page.setViewportSize({ width: 1024, height: 1300 });
  await page.goto(`/?module=${module}&item=${item}`);
};

test('monthly report: progress, what blocks sign-off, rows per item', async ({ page }) => {
  await open(page, 'report');
  await expect(page.getByText('0 of 5 ready')).toBeVisible();
  await expect(page.getByText(/items still blocks? sign-off/)).toBeVisible();
  await expect(page.getByText(/24-hour report .+ is missing the phone date, written date and reference/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Values over a limit (4)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '24-hour reports (1)' })).toBeVisible();
  await expect(page.getByText('41 times the limit').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download draft packet' })).toBeDisabled();
});

test('monthly report: one row expands, a cause needs a note, then it is recorded', async ({ page }) => {
  await open(page, 'report');
  await page.getByRole('button', { name: /Fecal coliform.*PA26239-4/ }).click();
  const form = page.locator('form.issue-cause-form').first();
  await form.getByLabel('Cause', { exact: true }).selectOption('Equipment or power failure');
  await form.getByRole('button', { name: 'Save cause' }).click();
  await expect(page.getByText(/short note/).first()).toBeVisible();
  await form.getByLabel('What happened (one line)').fill('UV disinfection bank lost power overnight');
  await form.getByRole('button', { name: 'Save cause' }).click();
  await expect(page.getByText('1 of 5 ready')).toBeVisible();
});

test('monthly report: tick several items and give them one cause', async ({ page }) => {
  await open(page, 'report');
  await page.getByLabel('Tick PA26239-3 to give it the same cause as others').check();
  await page.getByLabel('Tick PA26239-6 to give it the same cause as others').check();
  const bulk = page.getByRole('form', { name: 'Same cause for the ticked items' });
  await bulk.getByLabel('Cause', { exact: true }).selectOption('Storm or high inflow');
  await bulk.getByLabel('What happened (one line)').fill('Storm flow washed out the clarifiers on the 14th');
  await bulk.getByRole('button', { name: 'Save for 2 items' }).click();
  await expect(page.getByText('2 of 5 ready')).toBeVisible();
  await expect(page.getByText('Saved for PA26239-3, PA26239-6.')).toBeVisible();
});

test('monthly report: the 24-hour record refuses a written date before the phone date', async ({ page }) => {
  await open(page, 'report');
  await page.getByRole('button', { name: /Fecal coliform maximum.*PA26239-5/ }).click();
  await page.getByLabel('Date the permitting authority was phoned').fill('2026-09-18');
  await page.getByLabel('Date the written report went').fill('2026-09-15');
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('The written report cannot have gone before the phone call.')).toBeVisible();
  await page.getByLabel('Date the written report went').fill('2026-09-22');
  await page.getByLabel('Reference').fill('DEP call log 4471');
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText(/still open/).first()).toBeVisible();
});

test('signed off: certification packet, record locked', async ({ page }) => {
  await open(page, 'report-signed');
  await expect(page.getByText(/Signed off by Janet O/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save cause' })).toHaveCount(0);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download certification packet' }).click();
  const fs = await import('node:fs');
  const html = fs.readFileSync(await (await dl).path(), 'utf8');
  expect(html).toContain('Chosen by Janet O');
});

test('over-the-limit item: its values and its cause form', async ({ page }) => {
  await open(page, 'over');
  await expect(page.getByText(/times the limit/).first()).toBeVisible();
  await page.getByLabel('Cause', { exact: true }).selectOption('Treatment upset');
  await page.getByLabel('What happened (one line)').fill('Nitrification lost after cold snap');
  await page.getByRole('button', { name: 'Save cause' }).click();
  await expect(page.getByText('Cause recorded').first()).toBeVisible();
  // the form is drawn again after the save; its message must still be there
  await expect(page.getByText(/Saved for /).first()).toBeVisible();
});

test('24-hour item: refuses a phone date before the breach month', async ({ page }) => {
  await open(page, '24h');
  await page.getByLabel('Date the permitting authority was phoned').fill('2026-08-30');
  await page.getByRole('button', { name: 'Save record' }).click();
  await expect(page.getByText('The date phoned is before Sep 2026, the month of the breach.')).toBeVisible();
});

test('outfall item: status, next month and an action', async ({ page }) => {
  await open(page, 'outfall');
  await expect(page.getByText('1 bad month away').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in Outfall' })).toBeVisible();
});

test('glance: one line with a lozenge', async ({ page }) => {
  await open(page, 'outfall', 'outfall-glance');
  await expect(page.locator('.issue-glance .lozenge')).toHaveText('1 bad month away');
});
