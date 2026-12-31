import { expect, test } from '@playwright/test';

for (const width of [320, 390, 768, 1366]) {
  test('Android product tour stays readable and interactive at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const reduced = width === 320;
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.goto('/android/');
    const main = page.locator('main.android');
    await main.locator('img').evaluateAll(async images => {
      await Promise.all(images.map(async image => {
        const screenshot = image as HTMLImageElement;
        screenshot.loading = 'eager';
        await screenshot.decode();
      }));
    });
    await expect(main.locator('.valley')).toHaveCSS('animation-name', reduced ? 'none' : 'android-in');
    await main.getByRole('radio', { name: 'Day' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(main.getByRole('radio', { name: 'Night' })).toBeChecked();
    await expect(main.locator('.scene-note')).toContainText('₹44,310', { useInnerText: true });
    const gallery = main.locator('.gallery');
    await gallery.getByRole('radio', { name: 'Reports' }).focus();
    for (const [position, caption] of [
      ['right', 'purchases behind it'],
      ['left', 'category budget'],
      ['focus', 'weekly totals'],
    ]) {
      await page.keyboard.press('ArrowRight');
      const front = gallery.locator('.phone.' + position);
      await expect(front).toHaveCSS('z-index', '1');
      await expect(front).toHaveCSS('transform', 'none');
      await expect(gallery.locator('.screen-caption')).toContainText(caption, { useInnerText: true });
    }
    await main.getByRole('radio', { name: '₹2,400' }).check();
    await expect(main.locator('.scenario [aria-live]')).toHaveText(/₹11,940.*₹46,360/s, { useInnerText: true });
    await main.getByRole('radio', { name: '₹3,200' }).check();
    await expect(main.locator('.scenario [aria-live]')).toHaveText(/₹12,740.*₹45,560/s, { useInnerText: true });
    await main.getByText('Why was a payment skipped?').click();
    await expect(main.getByText(/History import checks/)).toBeVisible();
    await expect(main.locator('a[href*="play.google.com/store/apps/details?id=app.myfinbuddy.android"]')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const scale of ['100%', '125%']) {
      const overflow = await main.evaluate((node, size) => {
        document.documentElement.style.fontSize = size;
        const items = node.querySelectorAll('h1,h2,h3,p,summary,a,label,dt,dd');
        return document.documentElement.scrollWidth > innerWidth ||
          Array.from(items).some(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2);
      }, scale);
      expect(overflow).toBe(false);
    }
  });
}
