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

/** A synthetic thermal bill with a separate tax breakdown and a right-aligned payment total. */
export async function syntheticCounterBill(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 690;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#181814';
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px monospace';
    ctx.fillText('Taco Corner', 300, 56);
    ctx.font = '22px monospace';
    ctx.fillText('TAX INVOICE', 300, 97);
    const row = (label: string, value: string, y: number) => {
      ctx.textAlign = 'left';
      ctx.fillText(label, 24, y);
      ctx.textAlign = 'right';
      ctx.fillText(value, 576, y);
    };
    row('Date', '10/12/2026', 153);
    row('Item', 'Amount', 207);
    row('2 Bean Tacos', '300.00', 253);
    row('1 Soft Drink', '50.00', 296);
    row('Sub Total', '350.00', 358);
    row('CGST 2.5%', '8.75', 399);
    row('SGST 2.5%', '8.75', 440);
    ctx.font = 'bold 26px monospace';
    row('Amount Due (INR)', '367.50', 510);
    ctx.font = '22px monospace';
    row('Payment method', 'PhonePe', 567);
    ctx.textAlign = 'center';
    ctx.fillText('Thank you for visiting', 300, 646);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(data, 'base64');
}

/** A fictional delivery order with crossed-out prices, a coupon and a separate payment row. */
export async function syntheticDeliveryBill(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 800;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const row = (label: string, price: string, y: number, bold = false) => {
      ctx.fillStyle = '#20242c';
      ctx.font = (bold ? 'bold ' : '') + '25px Arial';
      ctx.textAlign = 'left';
      ctx.fillText(label, 30, y);
      ctx.textAlign = 'right';
      if (price) ctx.fillText(price, 730, y);
    };
    const oldPrice = (price: string, y: number) => {
      ctx.fillStyle = '#696969';
      ctx.textAlign = 'right';
      ctx.fillText(price, 595, y);
      ctx.fillRect(595 - ctx.measureText(price).width, y - 8, ctx.measureText(price).width, 2);
    };
    row('Lime Taco Kitchen', '', 60, true);
    row('2 x Veg Burrito', '₹320', 136);
    row('1 x Nachos', '₹100', 186);
    row('Bill Summary', '', 290, true);
    row('Item total', '₹420.00', 352);
    oldPrice('₹560.00', 352);
    row('GST (govt. taxes)', '₹21.00', 406);
    row('Packaging charges', '₹12.00', 459);
    row('Delivery fee', 'FREE', 509);
    oldPrice('₹30.00', 509);
    row('Platform fee', '₹5.50', 561);
    row('Grand total', '₹458.50', 637, true);
    row('Coupon applied', '- ₹60.00', 697);
    row('Paid', '₹398.50', 762, true);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(data, 'base64');
}
