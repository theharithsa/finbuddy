import { expect, test } from '@playwright/test';

for (const width of [320, 390, 1366]) {
  test('aligns the calendar and preserves ledger navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/app?demo=1');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Expenses').first().click();
    await button('Calendar').click();
    await expect(button('Calendar')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => document.fonts.ready);
    const grid = page.locator('.spend-grid');
    const errors = await grid.evaluate((container) => {
      const weekdays = Array.from(container.querySelectorAll(':scope > span'));
      const center = (node: Element) =>
        node.getBoundingClientRect().left + node.getBoundingClientRect().width / 2;
      return Array.from(container.querySelectorAll('button')).filter(
        (cell) =>
          cell.scrollWidth > cell.clientWidth + 1 ||
          cell.clientHeight < 44 ||
          !weekdays.some((label) => Math.abs(center(label) - center(cell)) < 1),
      ).length;
    });
    expect(errors).toBe(0);
    await button('Previous month').click();
    await expect(button('Next month')).toBeEnabled();
    await button('Today').click();
    await expect(grid.locator('[aria-current=date]')).toHaveAttribute('aria-pressed', 'true');
    await grid.locator('button').first().press('Enter');
    await expect(grid.locator('button').first()).toHaveAttribute('aria-pressed', 'true');
    await button('List').click();
    await expect(button('Filters')).toBeVisible();
  });
}
