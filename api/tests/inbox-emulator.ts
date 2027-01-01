import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAuth } from 'firebase-admin/auth';
import { account, api, app, db } from './emulator-fixture';
import { postMail, reconcileSms } from '../src/mail-posting';
import { scanBatch } from '../src/gmail-sync';

test('verified shares reconcile income once, even for a guest who joins after repaying', async () => {
  const [payer, friend, other] = await Promise.all([
    account(undefined, true),
    account(undefined, true),
    account(undefined, true),
  ]);
  const ledger = (uid: string) => db.collection('prod/data/users/' + uid + '/expenses');
  const income = db.collection('prod/data/users/' + payer.localId + '/householdIncome');
  const expense = { amount: 1000, date: '2024-01-01', description: 'Dinner', category: 'Food & Dining' };
  const create = () => ledger(payer.localId).add({ ...expense, createdAt: new Date().toISOString() });
  const payment = await create();
  const post = (path: string, body: unknown, who = payer) => api('/inbox/' + path, who.idToken, 'POST', body);
  const list = async (who: typeof payer) =>
    (await (await api('/inbox/splits', who.idToken)).json()) as {
      id: string;
      guestCode?: string;
      state: string;
    }[];
  const bill = { key: 'a'.repeat(64), expense };
  assert.equal((await post('bills', bill)).status, 409);
  assert.equal((await post('bills', { ...bill, link: payment.id }, other)).status, 409);
  assert.equal((await post('bills', { ...bill, link: payment.id })).status, 200);
  assert.equal((await post('bills', bill)).status, 200);
  assert.equal((await ledger(payer.localId).get()).size, 1);
  const input = {
    expenseId: payment.id,
    email: friend.email,
    total: 1000,
    share: 500,
    label: 'Dinner',
    payTo: 'payer@upi',
    friendUpi: 'friend@upi',
  };
  const invite = async (data: typeof input) => {
    const created = await post('splits', data);
    assert.equal(created.status, 200);
    return ((await created.json()) as { id: string }).id;
  };
  assert.equal((await post('splits', { ...input, share: 1000 })).status, 409);
  const id = await invite(input);
  assert.equal((await post('splits', input)).status, 409);
  assert.deepEqual(await list(other), []);
  const code = (await list(payer))[0].guestCode;
  assert.ok(code);
  assert.equal((await list(friend))[0].guestCode, undefined);
  const guest = () => api('/inbox/guest', undefined, 'POST', { code });
  assert.deepEqual(await (await guest()).json(), {
    date: expense.date,
    label: 'Dinner',
    share: 500,
    payTo: 'payer@upi',
  });
  assert.equal((await post('decision', { id, action: 'settle' }, other)).status, 404);
  const claim = () => post('claim', {}, friend);
  const claims = await Promise.all([claim(), claim()]);
  for (const r of claims) assert.equal(r.status, 200);
  assert.equal((await ledger(friend.localId).get()).size, 1);
  assert.equal((await ledger(friend.localId).get()).docs[0].get('amount'), 500);
  assert.equal((await payment.get()).get('amount'), 1000);
  const credit = {
    kind: 'credit' as const,
    amount: 500,
    paidOn: '2024-01-02',
    vpa: 'friend@upi',
    reference: '123456789012',
  };
  assert.equal(await postMail(db, payer.localId, 'credit-0', { ...credit, vpa: 'notfriend@upi' }), 'review');
  const results = await Promise.all(['1', '2'].map((key) => postMail(db, payer.localId, key, credit)));
  assert.deepEqual(results.sort(), ['credited', 'previous']);
  assert.equal((await guest()).status, 404);
  assert.equal((await post('decision', { id, action: 'settle' })).status, 200);
  assert.equal((await income.get()).size, 1);
  assert.equal((await income.get()).docs[0].get('amountPaise'), 50000);
  const guestEmail = 'later-' + payer.localId.toLowerCase() + '@example.test';
  const second = await invite({ ...input, email: guestEmail, expenseId: (await create()).id });
  const existing = await income.add({ date: '2024-01-03', amountPaise: 50000, name: 'UPI from friend' });
  assert.equal((await post('decision', { id: second, action: 'settle', paidOn: '2024-01-03' })).status, 409);
  assert.equal((await post('decision', { id: second, action: 'settle', incomeId: existing.id })).status, 200);
  assert.equal((await income.get()).size, 2);
  const newcomer = await account();
  assert.equal((await post('claim', {}, newcomer)).status, 403);
  await getAuth(app).updateUser(newcomer.localId, { email: guestEmail, emailVerified: true });
  const refreshed = await fetch(
    'http://' +
      process.env.FIREBASE_AUTH_EMULATOR_HOST +
      '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: guestEmail, password: 'synthetic-account-only', returnSecureToken: true }),
    },
  );
  const token = (await refreshed.json()) as { idToken: string };
  assert.equal((await post('claim', {}, { ...newcomer, idToken: token.idToken })).status, 200);
  assert.equal((await ledger(newcomer.localId).get()).size, 1);
  assert.equal((await ledger(newcomer.localId).get()).docs[0].get('amount'), 500);
  const third = await invite({ ...input, expenseId: (await create()).id });
  assert.equal((await post('decision', { id: third, action: 'settle', incomeId: existing.id })).status, 409);
  assert.equal((await post('decision', { id: third, action: 'cancel' })).status, 200);
  assert.equal((await post('decision', { id: third, action: 'settle' })).status, 409);
  const fourth = await invite({ ...input, expenseId: (await create()).id });
  await claim();
  assert.equal((await post('decision', { id: fourth, action: 'decline' }, friend)).status, 200);
  assert.equal((await ledger(friend.localId).get()).size, 1);
  const changed = await create();
  const stale = await invite({ ...input, expenseId: changed.id });
  await changed.update({ amount: 400 });
  assert.equal((await post('decision', { id: stale, action: 'settle' })).status, 409);
  const final = await invite({ ...input, expenseId: (await create()).id });
  const settle = () => post('decision', { id: final, action: 'settle', paidOn: '2024-01-04' });
  for (const r of await Promise.all([settle(), settle()])) assert.equal(r.status, 200);
  assert.equal((await income.get()).size, 3);
});

test('automatic imports match SMS in either order and never commit a stale grant', async (t) => {
  const user = await account(undefined, true);
  const uid = user.localId;
  const ledger = db.collection('prod/data/users/' + uid + '/expenses');
  const expense = { amount: 150, date: '2024-02-10', description: 'Swiggy', category: 'Food & Dining' };
  const item = { kind: 'expense' as const, expense };
  await ledger.doc('android-sms-first').set(expense);
  assert.equal(await postMail(db, uid, 'first', item), 'linked');
  assert.equal(await postMail(db, uid, 'first', item), 'previous');
  assert.equal(
    await postMail(db, uid, 'other', { ...item, expense: { ...expense, description: 'Different' } }),
    'review',
  );
  const next = { ...item, expense: { ...expense, amount: 210 } };
  assert.deepEqual((await Promise.all(['a', 'b'].map((key) => postMail(db, uid, key, next)))).sort(), [
    'created',
    'linked',
  ]);
  await ledger.doc('android-sms-second').set(next.expense);
  await reconcileSms(db, uid);
  assert.equal((await ledger.get()).size, 2);
  const ref = db.collection('prod/data/gmailSync').doc(uid);
  await ref.set({ version: 'current', encrypted: 'synthetic' });
  const status = await api('/inbox/gmail/status', user.idToken);
  assert.equal(status.status, 200);
  assert.ok(!JSON.stringify(await status.json()).includes('synthetic'));
  await assert.rejects(postMail(db, uid, 'closed', item, { ref, version: 'revoked' }));
  const original = global.fetch;
  t.mock.method(global, 'fetch', async (input: Parameters<typeof fetch>[0], options: RequestInit) => {
    if (!String(input).startsWith('https://gmail.googleapis.com/')) return original(input, options);
    if (String(input).includes('messages?')) return Response.json({ messages: [{ id: 'fake-receipt' }] });
    return Response.json({
      id: 'fake-receipt',
      payload: {
        mimeType: 'text/plain',
        headers: [{ name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass header.from=swiggy.com' }],
        body: { data: Buffer.from('Swiggy\nPaid ₹900.00\nDate: 12/11/2024').toString('base64url') },
      },
    });
  });
  const scan = () => scanBatch(db, ref, 'synthetic', 'current', 1, '', 2);
  assert.equal((await scan()).created, 1);
  assert.equal((await scan()).created, 0);
  assert.equal((await ledger.get()).size, 3);
  assert.equal((await api('/inbox/gmail/disconnect', user.idToken, 'POST', {})).status, 200);
  assert.equal((await ref.get()).exists, false);
});
