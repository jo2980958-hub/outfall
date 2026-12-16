// The list and the permit page never draw on top of each other, at any width.
import { test, expect } from '@playwright/test';

const overlap = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const w of [320, 375, 768, 900, 1024, 1280, 1440]) {
  test(`no overlap between list and permit at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto('/?module=outfall-home');
    await page.getByRole('radio', { name: /^All/ }).click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('permits are close');
    const list = await page.locator('.permits-list').boundingBox();
    const detail = await page.locator('.permits-detail').boundingBox();
    if (list && detail) expect(overlap(list, detail)).toBe(false);
    // open a permit (phones and tablets switch to it), then check again
    await page.locator('.permit-row').nth(1).click();
    await expect(page.locator('.detail h1')).toBeVisible();
    const list2 = await page.locator('.permits-list').boundingBox();
    const detail2 = await page.locator('.permits-detail').boundingBox();
    if (list2 && detail2) expect(overlap(list2, detail2)).toBe(false);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways).toBeLessThanOrEqual(1);
  });
}
