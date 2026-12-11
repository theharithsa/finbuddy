import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../api/shared/catalog';
import { customApp, expensePlatforms } from '../../api/shared/expense-apps';
import { normalizeScannedPrices } from '../../src/features/expenses/receipt-total';
import { suggestReceipt } from '../../src/features/expenses/receipt-suggestions';

const categories = DEFAULT_CATEGORIES.map((item) => item.name);
const read = (text: string) => suggestReceipt(text, categories, []);

describe('Indian household receipts', () => {
  it('takes the amount paid, Indian date and shop, and ignores tax and cash tendered', () => {
    expect(read('Zomato\nInvoice date 10/12/2026\nSub total 1,200.00\nTotal GST 49.50\nGrand Total Rs. 1,249.50\nCash tendered 1,500\nChange 250.50'))
      .toMatchObject({ amount: '1249.50', date: '2026-12-10', description: 'Zomato', platform: 'Zomato', category: 'Food & Dining' });
  });
  it.each([
    ['Transaction date Dec 1, 2026 00:05', '2026-12-01'],
    ['Ordered 30th November 2026   Paid on 1st December 2026', '2026-12-01'],
    ['Order date 30/11/26\nPaid on\n01/12/2026', '2026-12-01'],
    ['Invoice date\tDue date\n30/11/2026\t14/12/2026', '2026-11-30'],
    ['Payment time 2026-12-01T00:05:00+05:30', '2026-12-01'],
  ])('reads the printed calendar day from %s', (text, expected) => {
    expect(read(text).date).toBe(expected);
  });
  it('keeps distinct paid dates for review and declines unrelated or incomplete dates', () => {
    expect(read('Paid on 30 November 2026\nPaid on 1 December 2026').billDate.kind).toBe('ambiguous');
    for (const line of ['Payment due 12/12/2026', 'Coupon expires 01/01/2027', 'Order ID 2026-12-01', 'Paid on 10 Dec', 'Invoice 31/02/2026']) {
      expect(read(line).billDate.kind).toBe('missing');
    }
  });

  it('reads lakh grouping, a next-line amount and a named month', () => {
    expect(read('Green Clinic\nBill date 9-Dec-2026\nAmount paid\n₹1,23,456.78')).toMatchObject({ date: '2026-12-09', amount: '123456.78', category: 'Healthcare' });
  });

  it('uses the amount actually paid after a coupon and ignores comparison prices', () => {
    const receipt = ['Lime Taco Kitchen', 'Veg Burrito', 'Item total F560.00 ¥420.00',
      'GST (govt. taxes) 21.00', 'Delivery fee ¥30.00 FREE', 'Packaging 12.00', 'Platform fee 5.50',
      'Grand total 458.50', 'Coupon applied - 60.00', 'Paid', '₹398.50'].join('\n');
    expect(read(receipt)).toMatchObject({ amount: '398.50', description: 'Lime Taco Kitchen', category: 'Food & Dining' });
    expect(read(receipt).platform).toBeUndefined();
  });
  it.each([
    ['Amount due (INR)', '367.50'], ['Net total (incl. taxes): Rs. 367.50', ''],
    ['AMT PAYABLE: 367.50/-', ''], ['T0TAL AMOUNT .... 367. 50', ''], ['Total Amt. ₹367.50', ''],
    ['You paid', 'Rs.\\n367.50'], ['Amount charged: INR 367.50', ''],
  ])('reads a printed payment label %s', (label, next) => {
    expect(read([label, next.replace('\\n','\n')].join('\n')).amount).toBe('367.50');
  });
  it('asks for review if the settlement is illegible or differs across payments', () => {
    expect(read('Grand total 458.50\nCoupon applied -60.00\nPaid ???').total.kind).toBe('missing');
    expect(read('Grand total 458.50\nCoupon applied -60.00').amount).toBeUndefined();
    expect(read('Grand total 458.50\nCoupon applied -60.00\nPaid 7398.50').amount).toBeUndefined();
    expect(read('Grand total 458.50\nPaid 398.50\nPaid 410.00').total).toEqual({ kind: 'ambiguous', amounts: ['398.50', '410.00'] });
    expect(read('Grand total 458.50\nPaid via PhonePe').amount).toBe('458.50');
    expect(read('Tax 21.00\nItem total 420.00\nOrder ID 71234567\nCash tendered 500').amount).toBeUndefined();
  });
  it('recovers misread currency glyphs only with local evidence and a matching printed payment', () => {
    const scanned = 'Corner Kitchen\nGST (govt. taxes) 21.00\nDelivery partner fee 20.00 FREE\nPlatform fee ¥5.50\nGrand total #458.50\nCoupon applied -%60.00\nPaid ¥398.50';
    expect(read(normalizeScannedPrices(scanned)).amount).toBe('398.50');
    for (const other of [scanned.replace('60.00','50.00'), scanned.replace('GST (govt. taxes)', 'Tax'), scanned + '\nCurrency CNY', scanned.replace('¥398.50', '$398.50')]) {
      expect(read(normalizeScannedPrices(other)).amount).toBeUndefined();
    }
  });
  it('does not silently treat a foreign settlement as rupees', () => {
    for (const text of ['Paid $12.50', 'Paid ¥600', 'Soup $5.50\nTotal 8.25', 'Total INR 458.50\nPaid USD 4.50']) {
      expect(read(text).amount).toBeUndefined();
      expect(read(text).total.kind).toBe('foreign');
    }
    expect(read('USD equivalent 2.50\nAmount paid ₹210.00').amount).toBe('210.00');
  });

  it('can identify a local pharmacy even when the payment rail is PhonePe', () => {
    expect(read('Shanti Pharmacy\nTablets and medicines\nPaid via PhonePe\nNet payable 420')).toMatchObject({ category: 'Healthcare', platform: 'PhonePe', amount: '420.00' });
    expect(read('Generic invoice\nPayment method Google Pay\nTotal 50').category).toBeUndefined();
  });
  it('uses saved category and app names for the same merchant', () => {
    const result = suggestReceipt('Namma Yatri\nTrip fare\nTotal 128', [...categories, 'Office commute'], ['Namma Yatri'], [
      { category: 'Office commute', description: 'Office ride', app: 'Namma Yatri' },
    ]);
    expect(result).toMatchObject({ platform: 'Namma Yatri', category: 'Office commute' });
  });
  it('declines totals from conflicting amounts, other currencies, IDs or discounts', () => {
    for (const text of ['Total 50\nTotal 70', 'Total USD 90', 'Total items 4\nChange 10', 'Total tax 20\nInvoice 83420231201', 'Total -30', 'Total 25.129']) {
      expect(read(text).amount).toBeUndefined();
    }
    expect(read('Due date 12/12/2026\nDate 31/02/2026').date).toBeUndefined();
    expect(read('Invoice\nOrder 4128000').platform).toBeUndefined();
  });
  it('does not infer Cash from change, and distinguishes overlapping catalog names', () => {
    expect(read('Amazon Prime\nTotal 199\nCashback offer available').platform).toBe('Amazon Prime');
    expect(read('Invoice\nCash tendered 100\nTotal 58').platform).toBeUndefined();
  });
});

describe('saved expense apps', () => {
  it('deduplicates normalized spellings, preserves display names and encodes path separators', () => {
    expect(customApp('  My   UPI/App  ')).toEqual({ id: 'app-my%20upi%2Fapp', name: 'My UPI/App' });
    expect(customApp('sWIGGy')).toBeUndefined();
    expect(customApp('A'.repeat(81))).toBeUndefined();
    expect(customApp('Bad\nname')).toBeUndefined();
    expect(expensePlatforms(['My UPI', 'my upi', ' CASH ']).filter((v) => v.name.toLowerCase() === 'my upi')).toEqual([{ name: 'My UPI', category: 'General' }]);
  });
});
