import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/mail-analysis';
import { seal, openGrant } from '../src/gmail-sync';
function read(text: string, sender = 'swiggy.com') {
  return analyse(
    {
      id: 'fixture',
      payload: {
        headers: [{ name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass header.from=' + sender }],
        mimeType: 'text/plain',
        body: { data: Buffer.from(text).toString('base64url') },
      },
    },
    ['Food & Dining'],
    [],
  );
}
test('automatic receipt classification requires a supported authenticated sender, INR, date and paid amount', () => {
  const message = 'Swiggy\nDate: 12/11/2024\nPaid ₹450.50';
  assert.deepEqual(read(message), {
    kind: 'expense',
    expense: {
      description: 'Swiggy',
      app: 'Swiggy',
      date: '2024-11-12',
      category: 'Food & Dining',
      amount: 450.5,
    },
  });
  for (const text of ['Payment due', 'Refunded', 'Pending', 'Payment failed', 'Paid ₹390.20'])
    assert.equal(read(message + '\n' + text), undefined);
  assert.equal(read(message, 'swiggy.com.invalid'), undefined);
  assert.equal(read(message.replace('₹', '$')), undefined);
  assert.equal(read(message.replace('Paid', 'Total')), undefined);
  assert.equal(read('Paid ₹400'), undefined);
});
test('UPI receipts require bank authentication, sender, date, amount and reference', () => {
  const text = 'UPI credited INR 500.00 from VPA rahul@upi on 15/01/2024 UPI Ref: 123456789012';
  assert.deepEqual(read(text, 'alerts.hdfcbank.com'), {
    kind: 'credit',
    amount: 500,
    reference: '123456789012',
    vpa: 'rahul@upi',
    paidOn: '2024-01-15',
  });
  assert.equal(read(text, 'example.com'), undefined);
  assert.equal(read(text.replace('credited', 'debited'), 'hdfcbank.com'), undefined);
  assert.equal(read(text.replace('123456789012', ''), 'hdfcbank.com'), undefined);
});
test('stored Google grants are private to one account and environment', () => {
  const key = 'a'.repeat(64);
  const a = seal('first', 'example', key);
  assert.notEqual(a, seal('first', 'example', key));
  assert.equal(openGrant('first', a, key), 'example');
  assert.throws(() => openGrant('second', a, key));
});
