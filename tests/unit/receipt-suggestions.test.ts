import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../api/shared/catalog';
import { customApp, expensePlatforms } from '../../api/shared/expense-apps';
import { suggestReceipt } from '../../src/features/expenses/receipt-suggestions';

const categories = DEFAULT_CATEGORIES.map((item) => item.name);
const read = (text: string) => suggestReceipt(text, categories, []);

describe('Indian household receipts', () => {
  it('takes the amount paid, Indian date and shop, and ignores tax and cash tendered', () => {
    expect(read('Zomato\nInvoice date 10/12/2026\nSub total 1,200.00\nTotal GST 49.50\nGrand Total Rs. 1,249.50\nCash tendered 1,500\nChange 250.50'))
      .toMatchObject({ amount: '1249.50', date: '2026-12-10', description: 'Zomato', platform: 'Zomato', category: 'Food & Dining' });
  });
  it('reads lakh grouping, a next-line amount and a named month', () => {
    expect(read('Green Clinic\nBill date 9-Dec-2026\nAmount paid\n₹1,23,456.78')).toMatchObject({ date: '2026-12-09', amount: '123456.78', category: 'Healthcare' });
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
