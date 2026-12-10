import type { Page } from '@playwright/test';

export async function syntheticReceiptImage(page: Page, lines: string[], jpeg = false): Promise<Buffer> {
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
