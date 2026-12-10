import { expect, test, type Page } from '@playwright/test';

const lines = ['Zomato', 'Invoice date 10/12/2026', 'Sub total 300.00', 'Grand Total Rs. 315.50'];

async function receiptImage(page: Page, jpeg = false): Promise<Buffer> {
  const data = await page.evaluate(({ lines, jpeg }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 950;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 950, 400);
    ctx.font = '36px Arial';
    ctx.fillStyle = 'black';
    lines.forEach((text, i) => ctx.fillText(text, 40, 65 + i * 80));
    return canvas.toDataURL(jpeg ? 'image/jpeg' : 'image/png').split(',')[1];
  }, { lines, jpeg });
  return Buffer.from(data, 'base64');
}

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
    const buffer = pdf ? receiptPdf(format === 'scanned PDF' ? await receiptImage(page, true) : undefined) : await receiptImage(page);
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
