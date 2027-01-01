import { expect, test } from 'vitest';
import { billCandidates } from './bill-candidates';
const payment = {
  id: 'android-sms-1',
  amount: 500,
  date: '2026-12-31',
  description: 'Taco Bell',
  category: 'Food & Dining',
  createdAt: '2026-12-31',
};

test('only suggests one same-day SMS payment with a matching amount and merchant', () => {
  const data = [{ ...payment, id: 'manual' }, payment, { ...payment, id: 'android-sms-2', date: '2026-12-21' }];
  const result = billCandidates(data, '500.00', payment.date, 'TACO-BELL');
  expect(result.suggested).toBe(payment.id);
  expect(result.matches[0]).toBe(payment);
  expect(billCandidates(data, '500', payment.date, 'Another shop').suggested).toBe('');
  expect(billCandidates(data, '500', '2026-12-28', payment.description).suggested).toBe('');
  expect(billCandidates(data, '499.99', payment.date, payment.description).matches).toEqual([]);
  expect(
    billCandidates([...data, { ...payment, id: 'android-sms-3' }], '500', payment.date, payment.description)
      .suggested,
  ).toBe('');
});
