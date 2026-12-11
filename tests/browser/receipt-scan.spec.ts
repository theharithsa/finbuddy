import { expect, test } from '@playwright/test';
import { syntheticCounterBill, syntheticDeliveryBill, syntheticReceiptImage } from './receipt-fixtures';

const lines = ['Zomato', 'Invoice date 10/12/2026', 'Sub total 300.00', 'Grand Total Rs. 315.50'];

function receiptPdf(jpeg?: Buffer, textLayer?: string): Buffer {
  const content = jpeg ? 'q 475 0 0 200 0 0 cm /Img Do Q' : textLayer ?? 'BT /F 18 Tf 16 165 Td 38 TL ' + lines.map((s) => '(' + s + ') Tj T*').join(' ') + ' ET';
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


for (const edit of ['note', 'amount', 'cleared amount'] as const) {
  test('reads the settled delivery total while the user edits ' + edit, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/app?demo=1');
    await page.getByRole('button', { name: 'Add expense', exact: true }).click();
    const form = page.getByRole('dialog');
    const amount = form.getByRole('textbox', { name: 'Amount', exact: true });
    const bill = await syntheticDeliveryBill(page);
    let release!: () => void;
    let held = false;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route(/\/(?:src\/features\/expenses\/receipt-reader\.ts|assets\/receipt-reader[^/]*\.js)(?:\?.*)?$/, async (route) => {
      held = true;
      await gate;
      await route.continue();
    });
    try {
      await form.getByLabel('Scan a bill').setInputFiles({ name: 'delivery.png', mimeType: 'image/png', buffer: bill });
      await expect.poll(() => held).toBe(true);
      await expect(form.getByRole('status')).toContainText('Reading the bill');
      if (edit === 'note') {
        await form.getByLabel('Note').fill('Dinner with family');
      } else {
        await amount.fill('399');
        if (edit === 'cleared amount') await amount.fill('');
      }
    } finally { release(); }
    await expect(form.getByRole('status')).toContainText('Bill read', { timeout: 65000 });
    if (edit === 'amount') {
      await expect(amount).toHaveValue('399');
      await form.getByRole('button', { name: 'Use ₹398.50' }).click();
    }
    await expect(amount).toHaveValue('398.50');
    await expect(form.getByLabel('Category', { exact: true })).toHaveValue('Food & Dining');
    await expect(form.getByLabel('App or payment method')).toHaveValue('');
    await expect(form.getByLabel('Note')).toHaveValue(edit === 'note' ? 'Dinner with family' : 'Lime Taco Kitchen');
  });
}

test('reads a counter bill labelled Amount Due and pairs both columns of a PDF', async ({ page }) => {
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const upload = form.getByLabel('Scan a bill');
  await upload.setInputFiles({ name: 'counter.png', mimeType: 'image/png', buffer: await syntheticCounterBill(page) });
  await expect(form.getByLabel('Amount')).toHaveValue('367.50', { timeout: 65000 });
  await expect(form.getByLabel('App or payment method')).toHaveValue('PhonePe');
  // PDFs may draw every label before drawing the separate column of prices.
  const column = (x: number, rows: string[]) => rows.map((s, i) => 'BT /F 13 Tf ' + x + ' ' + (174 - 30 * i) + ' Td (' + s + ') Tj ET').join('\n');
  const labels = column(15, ['Corner Kitchen', 'Item total', 'Grand total', 'Coupon applied', 'Paid']);
  await upload.setInputFiles({ name: 'columns.pdf', mimeType: 'application/pdf', buffer: receiptPdf(undefined, labels + '\n' + column(290, ['', '240.00', '255.00', '-25.00', 'INR 230.00'])) });
  await expect(form.getByLabel('Amount')).toHaveValue('230.00');
  await expect(form.getByLabel('Note')).toHaveValue('Corner Kitchen');
});

test('explains missing totals and lets the user choose between conflicting paid amounts', async ({ page }) => {
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const upload = form.getByLabel('Scan a bill');
  const content = (rows: string[]) => 'BT /F 14 Tf 20 170 Td 30 TL ' + rows.map((s) => '(' + s + ') Tj T*').join(' ') + ' ET';
  await upload.setInputFiles({ name: 'ambiguous.pdf', mimeType: 'application/pdf', buffer: receiptPdf(undefined, content(['North Cafe', 'Grand total 240', 'Paid INR 220', 'Paid INR 210'])) });
  await expect(form.getByRole('status')).toContainText('different totals');
  await expect(form.getByLabel('Amount')).toHaveValue('');
  await form.getByRole('button', { name: 'Use ₹210.00' }).click();
  await expect(form.getByLabel('Amount')).toHaveValue('210.00');
  await upload.setInputFiles({ name: 'partial.pdf', mimeType: 'application/pdf', buffer: receiptPdf(undefined, content(['North Cafe', 'Item total 240', 'GST 12.00'])) });
  await expect(form.getByRole('status')).toContainText('paid amount wasn’t clear', { timeout: 65000 });
  await expect(form.getByLabel('Amount')).toHaveValue('210.00');
  await expect(form.getByRole('group', { name: 'Suggested receipt totals' })).toHaveCount(0);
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

test('asks for an undated bill and keeps the chosen date when saved', async ({ page }) => {
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const pdf = receiptPdf(undefined, 'BT /F 18 Tf 16 165 Td 38 TL (Coffee Kitchen) Tj T* (Food delivery) Tj T* (Paid INR 125.00) Tj ET');
  await form.getByLabel('Scan a bill').setInputFiles({ name: 'coffee.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(form.getByLabel('Amount', { exact: true })).toHaveValue('125.00');
  const date = form.getByLabel('Date', { exact: true });
  await expect(date).toHaveValue('');
  await form.getByRole('button', { name: 'Save expense' }).click();
  await expect(form.getByRole('alert')).toContainText('Choose a date');
  await form.getByRole('button', { name: 'Use today' }).click();
  await expect(date).not.toHaveValue('');
  await date.fill('2026-12-01');
  await form.getByRole('button', { name: 'Save expense' }).click();
  await expect(form).toHaveCount(0);
});

test('saves a December payment from a November order in the December ledger', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00+05:30'));
  await page.goto('/app?demo=1');
  await page.getByRole('button', { name: 'Add expense', exact: true }).click();
  const form = page.getByRole('dialog');
  const pdf = receiptPdf(undefined, 'BT /F 15 Tf 16 175 Td 30 TL (Corner Cafe) Tj T* (Ordered 30th November 2026) Tj T* (Paid on Dec 1, 2026) Tj T* (Coffee) Tj T* (Paid INR 125.00) Tj ET');
  await form.getByLabel('Scan a bill').setInputFiles({ name: 'december.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(form.getByLabel('Date', { exact: true })).toHaveValue('2026-12-01');
  await form.getByRole('button', { name: 'Save expense' }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('button', { name: 'Expenses', exact: true }).first().click();
  await expect(page.locator('.m3-expense-group').filter({ hasText: 'Corner Cafe' }).getByRole('heading')).toContainText(/1 Dec 2026|Dec 1, 2026/);
});
