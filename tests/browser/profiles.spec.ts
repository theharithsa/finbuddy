import { expect, test, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { profileWalkthrough } from './profile-walkthrough';

const fromApi = createRequire(new URL('../../api/package.json', import.meta.url));
const { initializeApp } = fromApi(
  'firebase-admin/app',
) as typeof import('../../api/node_modules/firebase-admin/lib/app/index');
const { getAuth } = fromApi(
  'firebase-admin/auth',
) as typeof import('../../api/node_modules/firebase-admin/lib/auth/index');

for (const width of [1365, 390]) {
  const kind = width === 390 ? 'Household' : 'Business';
  test(
    'shares a ' + kind + ' profile from the account photo at ' + width + 'px',
    async ({ browser, page }) => {
      test.setTimeout(120000);
      const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
      expect(host).toMatch(/^(127\.0\.0\.1|localhost):9099$/);
      const auth = getAuth(initializeApp({ projectId: 'demo-finbuddy' }, randomUUID()));
      const password = randomUUID() + '-test-only';
      async function signIn(target: Page, name: string) {
        const email = randomUUID() + '@example.test';
        await auth.createUser({ displayName: name, email, emailVerified: true, password });
        await target.goto('/signin');
        await target.getByLabel('Email', { exact: true }).fill(email);
        await target.getByLabel('Password', { exact: true }).fill(password);
        await target.getByRole('button', { name: 'Sign in', exact: true }).click();
        await expect(
          target.getByRole('heading', { name: 'Your money, in view.', exact: true }),
        ).toBeVisible();
        return email;
      }
      const guestContext = await browser.newContext({
        viewport: { width, height: 920 },
        baseURL: 'http://127.0.0.1:5173',
      });
      try {
        await page.setViewportSize({ width, height: 920 });
        await signIn(page, 'Studio owner');
        const guest = await guestContext.newPage();
        const email = await signIn(guest, 'Studio teammate');
        await profileWalkthrough(page, guest, email, 'Studio ' + width, kind);
      } finally {
        await guestContext.close();
      }
    },
  );
}
