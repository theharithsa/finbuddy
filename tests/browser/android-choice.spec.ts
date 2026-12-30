import { devices, expect, test } from '@playwright/test';

const store = 'https://play.google.com/store/apps/details?id=app.myfinbuddy.android';

test.describe('Android browser entry', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent, viewport: { width: 320, height: 650 }, hasTouch: true });

  for (const route of ['/', '/app', '/signin']) {
    test('offers a fixed launch and a browser session on ' + route, async ({ page }) => {
      await page.goto(route);
      const choice = page.getByRole('dialog', { name: 'Open FinBuddy' });
      await expect(choice).toBeVisible();
      const fallback = new URL(route + '?android=unavailable', page.url());
      await expect(choice.getByRole('link', { name: 'Open Android app' })).toHaveAttribute('href',
        'intent://open/app#Intent;scheme=finbuddy;package=app.myfinbuddy.android;S.browser_fallback_url=' +
          encodeURIComponent(fallback.href) + ';end');
      expect(await choice.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      const proceed = choice.getByRole('button', { name: 'Continue in browser' });
      expect(await proceed.evaluate((button: HTMLButtonElement) => {
        button.click();
        return sessionStorage.getItem('finbuddy.continueInBrowser');
      })).toBe('1');
      await expect(choice).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(route);
      await page.goto(route === '/' ? '/signin' : '/');
      await page.waitForLoadState('load');
      await expect(choice).toHaveCount(0);
    });
  }

  test('recovers from a missing or older app without another automatic launch', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto('/signin?android=unavailable');
    const choice = page.getByRole('dialog', { name: 'App didn’t open?' });
    await expect(choice).toHaveCSS('animation-name', 'none');
    await expect(choice.getByRole('link', { name: 'Get FinBuddy on Google Play' })).toHaveAttribute('href', store);
    await page.keyboard.press('Tab');
    await expect(choice.getByRole('button', { name: 'Continue in browser' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(choice).toHaveCount(0);
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  });

  test('works without tab storage and offers the public Play listing', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', { get: () => { throw new Error('Storage disabled'); } });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Continue in browser' }).click();
    await expect(page.locator('.fb-choice')).toHaveCount(0);
    await page.reload();
    const install = page.getByRole('link', { name: 'Get FinBuddy on Google Play', exact: true });
    await expect(install).toBeVisible();
    await expect(install).toHaveAttribute('href', store);
    await page.route(store, route => route.fulfill({ contentType: 'text/html', body: '<title>Play</title>' }));
    await install.click();
    await expect(page).toHaveURL(store);
  });

  test('leaves demos, callbacks, direct links and installed web apps alone', async ({ page }) => {
    for (const path of ['/app?demo=1', '/signin?mode=signIn', '/app?invite=sample', '/#tour', '/android/', '/docs/']) {
      await page.goto(path);
      await expect(page.locator('.fb-choice')).toHaveCount(0);
    }
    await page.addInitScript(() => {
      const match = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => match(query === '(display-mode: browser)' ? 'not all' : query);
    });
    await page.goto('/');
    await expect(page.locator('.fb-choice')).toHaveCount(0);
  });
});

test('desktop visitors go straight to the homepage', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.fb-choice')).toHaveCount(0);
});
