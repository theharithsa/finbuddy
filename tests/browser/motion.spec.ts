import { expect, test } from '@playwright/test';

for (const width of [320, 1366]) {
  test('keeps public actions and workspace feedback accessible at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const demo = page.locator('.hero .button').first();
    await expect(page.locator('.hero .hero-figure')).toHaveCSS('animation-name', 'buddy-arrive');
    await expect(demo).toHaveCSS('border-radius', '14px');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.hero .hero-figure')).toHaveCSS('animation-name', 'none');
    await expect(demo).toHaveCSS('transition-duration', '0s');

    await page.goto('/signin');
    await expect(page.locator('.m3-login-links button').first()).toHaveCSS('min-height', '44px');
    await page.goto('/app?demo=1');
    const more = page.getByRole('button', { name: 'More', exact: true });
    await expect(page.locator('.m3-route')).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.m3-brand-link')).toHaveCSS('min-height', '44px');
    await page.evaluate(() => document.fonts.ready);
    const banner = page.locator('.m3-demo-banner');
    expect(await banner.evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight < 90)).toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await more.press('Enter');
    const drawer = page.getByRole('dialog', { name: 'More' });
    await expect(drawer).toHaveCSS('animation-name', 'm3-drawer-in');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(more).toBeFocused();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await more.click();
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toHaveCSS('animation-name', 'm3-drawer-in');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
