import { expect, type Page } from '@playwright/test';

export async function profileWalkthrough(owner: Page, guest: Page, guestEmail: string, name: string) {
  const verify = expect.configure({ timeout: 20000 });
  const switcher = (page: Page) => page.getByRole('button', { name: /^Switch profile, current profile/ });
  async function menu(page: Page, item: string) {
    await switcher(page).click();
    await page.getByRole('menuitem', { name: item, exact: true }).click();
  }
  await menu(owner, 'Add profile');
  const add = owner.getByRole('dialog', { name: 'Add profile' });
  await add.getByLabel('Profile name').fill(name);
  await add.getByLabel('Profile type').selectOption('Business');
  await add.getByLabel('Profile colour').selectOption('jade');
  await add.getByRole('button', { name: 'Create profile' }).click();
  await verify(owner.getByRole('heading', { name, exact: true })).toBeVisible();
  await owner.getByRole('button', { name: 'View expenses' }).click();
  await expect(owner.getByRole('heading', { name: 'No expenses in this period' })).toBeVisible();
  await owner.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = owner.getByRole('dialog', { name: 'Add expense', exact: true });
  await form.getByLabel('Amount').fill('249.50');
  await form.getByLabel('Category', { exact: true }).selectOption('Food & Dining');
  const note = 'Studio lunch ' + name;
  await form.getByLabel('Note', { exact: false }).fill(note);
  await form.getByRole('button', { name: 'Save expense' }).click();
  await expect(owner.getByRole('button', { name: 'Edit expense: ' + note })).toBeVisible();
  await menu(owner, 'Manage profile');
  const manage = owner.getByRole('dialog', { name: 'Manage ' + name });
  await manage.getByLabel('Their email address').fill(guestEmail);
  await manage.getByRole('combobox', { name: 'Permission', exact: true }).selectOption('viewer');
  await manage.getByRole('button', { name: 'Create invitation' }).click();
  const link = manage.getByLabel(/Private invitation link/);
  await expect(link).toHaveValue(/#invite=/);
  const url = await link.inputValue();
  expect(new URL(url).origin).toBe(new URL(owner.url()).origin);
  await owner.keyboard.press('Escape');
  await guest.goto(url);
  const inbox = guest.getByRole('dialog', { name: 'Profile invitations and archive' });
  const accept = inbox.getByRole('button', { name: 'Accept invitation' });
  await verify(accept).toBeVisible();
  await accept.click();
  await expect(guest.getByRole('heading', { name, exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'View expenses' }).click();
  await expect(guest.getByText(note, { exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Add expense', exact: true })).toHaveCount(0);
  await menu(guest, 'Personal');
  await expect(switcher(guest)).toHaveAccessibleName('Switch profile, current profile Personal');
  await guest
    .getByRole('navigation', { name: 'Workspace', exact: true })
    .getByRole('button', { name: 'Expenses', exact: true })
    .click();
  await expect(guest.getByRole('heading', { name: 'Expenses', exact: true })).toBeVisible();
  await expect(guest.getByText(note, { exact: true })).toHaveCount(0);
  await menu(guest, name);
  await expect(guest.getByRole('heading', { name, exact: true })).toBeVisible();
  await menu(owner, 'Manage profile');
  owner.once('dialog', (dialog) => dialog.accept());
  await manage.getByRole('button', { name: 'Archive profile' }).click();
  await expect(switcher(owner)).toHaveAccessibleName('Switch profile, current profile Personal');
  await guest.reload();
  await expect(switcher(guest)).toHaveAccessibleName('Switch profile, current profile Personal');
  await expect(guest.getByText(note, { exact: true })).toHaveCount(0);
}
