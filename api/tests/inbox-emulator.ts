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
  // The payer recorded the transfer before the guest joined. Advance past link expiry.
  await db.collection('prod/data/expenseSplits').doc(second).update({ createdAt: '2024-01-01T00:00:00Z' });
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
      body: JSON.stringify({
        email: guestEmail,
        password: 'synthetic-account-only',
        returnSecureToken: true,
      }),
    },
  );
  const token = (await refreshed.json()) as { idToken: string };
  assert.equal((await post('claim', {}, { ...newcomer, idToken: token.idToken })).status, 200);
  assert.equal((await ledger(newcomer.localId).get()).size, 1);
  assert.equal((await ledger(newcomer.localId).get()).docs[0].get('amount'), 500);
  const historical = (await list({ ...newcomer, idToken: token.idToken })).find((row) => row.id === second);
  assert.equal(historical?.state, 'settled');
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

test('offline repayment stays settled when the verified guest joins after 31 days', async () => {
  const payer = await account(undefined, true);
  const email = 'guest-' + payer.localId.toLowerCase() + '@example.test';
  const root = db.collection('prod/data/users').doc(payer.localId);
  const age = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const createdAt = age(31);
  const date = createdAt.slice(0, 10);
  const paidOn = age(30).slice(0, 10);
  const payment = await root.collection('expenses').add({
    amount: 1000,
    category: 'Food & Dining',
    description: 'Dinner',
    date,
    createdAt,
  });
  const send = (path: string, data: unknown) => api('/inbox/' + path, payer.idToken, 'POST', data);
  const invite = await send('splits', {
    expenseId: payment.id,
    email,
    total: 1000,
    share: 500,
    label: 'Dinner',
  });
  assert.equal(invite.status, 200);
  const { id } = (await invite.json()) as { id: string };
  const ref = db.collection('prod/data/expenseSplits').doc(id);
  const code = (await ref.get()).get('guestCode');
  const link = () => api('/inbox/guest', undefined, 'POST', { code });
  assert.equal((await link()).status, 200);
  // Move the invitation beyond the public link lifetime. An unpaid split must stay collectible.
  await ref.update({ createdAt });
  assert.equal((await link()).status, 404);
  const list = async (token: string) =>
    (await (await api('/inbox/splits', token)).json()) as {
      state: string;
      guestCode?: string;
      paidOn?: string;
      offline?: boolean;
      incomeId?: string;
    }[];
  const [expired] = await list(payer.idToken);
  assert.equal(expired.state, 'pending');
  assert.equal(expired.guestCode, undefined);
  const settle = () => send('decision', { id, action: 'settle', offline: true, paidOn });
  assert.equal((await settle()).status, 200);
  const guest = await account(undefined, true, email);
  const claim = () => api('/inbox/claim', guest.idToken, 'POST', {});
  assert.deepEqual(await (await claim()).json(), { count: 1 });
  assert.deepEqual(await (await claim()).json(), { count: 0 });
  assert.equal((await settle()).status, 200);
  for (const token of [payer.idToken, guest.idToken]) {
    const rows = await list(token);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, 'settled');
    assert.equal(rows[0].paidOn, paidOn);
    assert.equal(rows[0].offline, true);
    assert.equal(rows[0].guestCode, undefined);
  }
  const guestRoot = db.collection('prod/data/users').doc(guest.localId);
  const shares = await guestRoot.collection('expenses').get();
  assert.equal(shares.size, 1);
  assert.equal(shares.docs[0].get('amount'), 500);
  assert.equal(shares.docs[0].get('date'), date);
  assert.equal((await payment.get()).get('amount'), 1000);
  const income = await root.collection('householdIncome').get();
  assert.equal(income.size, 1);
  assert.equal(income.docs[0].get('amountPaise'), 50000);
  assert.equal(income.docs[0].get('date'), paidOn);
  assert.equal((await list(payer.idToken))[0].incomeId, income.docs[0].id);
  assert.equal((await list(guest.idToken))[0].incomeId, undefined);
  assert.equal((await link()).status, 404);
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
  for (const action of ['connect', 'sync']) {
    const result = await api(
      '/inbox/gmail/' + action,
      user.idToken,
      'POST',
      action === 'connect' ? { code: 'synthetic-only' } : {},
    );
    assert.equal(result.status, 503);
    assert.equal(((await result.json()) as { error: { code: string } }).error.code, 'gmail_unavailable');
  }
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
        headers: [
          { name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass header.from=swiggy.com' },
        ],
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

test('group shares stay private and retain the payment lock across independent decisions', async () => {
  const [payer, first, second] = await Promise.all([
    account(undefined, true),
    account(undefined, true),
    account(undefined, true),
  ]);
  const ledger = (uid: string) => db.collection('prod/data/users/' + uid + '/expenses');
  const payment = await ledger(payer.localId).add({
    amount: 1000,
    date: '2024-01-01',
    category: 'Food & Dining',
    description: 'Lunch',
    createdAt: new Date().toISOString(),
  });
  const invite = (a: number, b: number, email = second.email) =>
    api('/inbox/splits', payer.idToken, 'POST', {
      total: 1000,
      label: 'Lunch',
      expenseId: payment.id,
      mode: 'percent',
      friends: [
        { email: first.email, value: a },
        { email, value: b },
      ],
    });
  assert.equal((await invite(40, 60)).status, 409);
  assert.equal((await invite(25, 30, first.email.toUpperCase())).status, 409);
  const attempts = await Promise.all([invite(25, 30), invite(25, 30)]);
  assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 409]);
  const rows = (await (await api('/inbox/splits', payer.idToken)).json()) as {
    id: string;
    share: number;
    guestCode: string;
  }[];
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].guestCode, rows[1].guestCode);
  const decide = (share: number, action: string) =>
    api('/inbox/decision', payer.idToken, 'POST', {
      id: rows.find((x) => x.share === share)!.id,
      action,
      paidOn: '2024-01-02',
    });
  assert.equal((await decide(250, 'cancel')).status, 200);
  assert.equal((await invite(25, 30)).status, 409);
  assert.equal((await decide(300, 'settle')).status, 200);
  for (const friend of [first, second]) await api('/inbox/claim', friend.idToken, 'POST', {});
  assert.equal((await ledger(first.localId).get()).size, 0);
  assert.equal((await ledger(second.localId).get()).docs[0].get('amount'), 300);
  const visible = (await (await api('/inbox/splits', second.idToken)).json()) as Record<string, unknown>[];
  assert.equal(visible.length, 1);
  assert.equal(visible[0].source, undefined);
  assert.equal(visible[0].guestCode, undefined);
  assert.equal(visible[0].state, 'settled');
});
