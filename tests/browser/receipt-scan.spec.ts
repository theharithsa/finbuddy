import { expect, test } from '@playwright/test';
import { syntheticReceiptImage } from './receipt-fixtures';

const lines = ['Zomato', 'Invoice date 10/12/2026', 'Sub total 300.00', 'Grand Total Rs. 315.50'];

function receiptPdf(jpeg?: Buffer): Buffer {
  const content = jpeg ? 'q 475 0 0 200 0 0 cm /Img Do Q' : 'BT /F 18 Tf 16 165 Td 38 TL ' + lines.map((s) => '(' + s + ') Tj T*').join(' ') + ' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 475 200] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> /XObject << ' + (jpeg ? '/Img 6 0 R' : '') + ' >> >> >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ].map((s) => Buffer.from(s));
  if (jpeg) objects.push(Buffer.concat([Buffer.from('<< /Type /XObject /Subtype /Image /Width 950 /Height 400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'), jpeg, Buffer.from('\nendstream')]));
  const segments = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  let position = segments[0].length;
  objects.forEach((object, i) => {
    offsets.push(position);
    const entry = Buffer.concat([Buffer.from((i + 1) + ' 0 obj\n'), object, Buffer.from('\nendobj\n')]);
    segments.push(entry); position += entry.length;
  });
  const entries = offsets.slice(1).map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  segments.push(Buffer.from('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' + entries + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + position + '\n%%EOF'));
  return Buffer.concat(segments);
}

for (const format of ['photo', 'digital PDF', 'scanned PDF'] as const) {
  test('reads and reviews a real ' + format + ' in the demo', async ({ page }) => {
    test.setTimeout(100_000);
    if (format === 'scanned PDF') await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/app?demo=1');
    await page.getByRole('button', { name: 'Add expense', exact: true }).click();
    const form = page.getByRole('dialog');
    const external: string[] = [];
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === new URL(page.url()).origin) return route.continue();
      external.push(new URL(route.request().url()).hostname);
      return route.abort();
    });
    const pdf = format !== 'photo';
    const buffer = pdf ? receiptPdf(format === 'scanned PDF' ? await syntheticReceiptImage(page, lines, true) : undefined) : await syntheticReceiptImage(page, lines);
    await form.getByLabel('Scan a bill').setInputFiles({ name: pdf ? 'bill.pdf' : 'bill.png', mimeType: pdf ? 'application/pdf' : 'image/png', buffer });
    await expect(form.getByLabel('Amount')).toHaveValue('315.50', { timeout: 65000 });
    await expect(form.getByLabel('Date', { exact: true })).toHaveValue('2026-12-10');
    await expect(form.getByLabel('Category', { exact: true })).toHaveValue('Food & Dining');
    await expect(form.getByLabel('App or payment method')).toHaveValue('Zomato');
    await form.getByLabel('Amount').fill('310.00');
    await form.getByLabel('App or payment method').selectOption({ label: 'Add a new app…' });
    await form.getByLabel('New app name').fill('Neighbourhood Pay');
    await form.getByRole('button', { name: 'Save expense' }).click();
    await expect(form).toHaveCount(0);
    await page.getByRole('button', { name: 'Add expense', exact: true }).click();
    await form.getByRole('button', { name: /More details/ }).click();
    await expect(form.getByLabel('App or payment method').locator('option', { hasText: 'Neighbourhood Pay' })).toHaveCount(1);
    expect(external).toEqual([]);
  });
}
test('keeps manual edits when a bill is replaced or cannot be read', async ({ page }) => {
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Amount').fill('299');
  const upload = form.getByLabel('Scan a bill');
  await upload.setInputFiles({ name: 'first.pdf', mimeType: 'application/pdf', buffer: receiptPdf() });
  await expect(form.getByRole('status')).toContainText('Bill read');
  await expect(form.getByLabel('Amount')).toHaveValue('299');
  await form.getByLabel('Category', { exact: true }).selectOption('Shopping');
  await upload.setInputFiles({ name: 'unclear.png', mimeType: 'image/png', buffer: Buffer.from('unreadable') });
  await expect(form.getByRole('status')).toContainText('Couldn’t read');
  await expect(form.getByLabel('Amount')).toHaveValue('299');
  await expect(form.getByLabel('Category', { exact: true })).toHaveValue('Shopping');
  await expect(form.getByLabel('Note')).toHaveValue('');
  await expect(form.getByLabel('App or payment method')).toHaveValue('');
  await expect(form.getByRole('button', { name: 'Save expense' })).toBeEnabled();
});

test('opens the receipt picker from the keyboard, previews the photo and clears it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const input = form.getByLabel('Scan a bill');
  const target = form.locator('label:has(input[type="file"])');
  await form.getByLabel('Amount').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(input).toBeFocused();
  await expect(target).toHaveCSS('outline-style', 'solid');
  const buffer = await syntheticReceiptImage(page, lines);
  const selection = page.waitForEvent('filechooser', { timeout: 6000 });
  await page.keyboard.press('Enter');
  const chooser = await selection;
  const bill = { name: 'breakfast-bill.png', mimeType: 'image/png', buffer };
  await chooser.setFiles(bill);
  await expect(target.getByText(bill.name)).toBeVisible();
  const thumbnail = target.locator('img');
  await expect(thumbnail).toBeVisible();
  const originalUrl = await thumbnail.getAttribute('src');
  expect(originalUrl).toMatch(/^blob:/);
  await expect(form.getByLabel('Amount')).toHaveValue('315.50', { timeout: 65000 });
  await form.getByRole('button', { name: 'Clear file' }).click();
  await expect(target.getByText('Choose file')).toBeVisible();
  await expect(thumbnail).toHaveCount(0);
  expect(await page.evaluate(async (url) => {
    try { return (await fetch(url!)).ok; } catch { return false; }
  }, originalUrl)).toBe(false);
  await input.setInputFiles(bill);
  await expect(thumbnail).toBeVisible();
});

test('accepts a dropped PDF and keeps it when a later drop is invalid', async ({ page }) => {
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const input = form.getByLabel('Scan a bill');
  const target = form.locator('label:has(input[type="file"])');
  const data = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(bytes)], 'lunch.pdf', { type: 'application/pdf' }));
    return transfer;
  }, [...receiptPdf()]);
  await target.dispatchEvent('dragover', { dataTransfer: data });
  await expect(target.getByText('Drop bill')).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer: data });
  await expect(target.getByText('lunch.pdf')).toBeVisible();
  await expect(form.getByLabel('Amount')).toHaveValue('315.50');
  expect(await target.locator('img').count()).toBe(0);
  const tooMany = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['1'], 'first.jpg', { type: 'image/jpeg' }));
    transfer.items.add(new File(['2'], 'second.jpg', { type: 'image/jpeg' }));
    return transfer;
  });
  await target.dispatchEvent('drop', { dataTransfer: tooMany });
  await expect(form.getByRole('alert')).toHaveText('Choose one bill at a time.');
  await input.setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('Sample') });
  await expect(form.getByRole('alert')).toHaveText('Choose a JPEG, PNG, WebP or PDF receipt.');
  await expect(target.getByText('lunch.pdf')).toBeVisible();
  await form.getByRole('button', { name: 'Clear file' }).click();
  await expect(form.getByRole('alert')).toHaveCount(0);
  await data.dispose();
  await tooMany.dispose();
});
