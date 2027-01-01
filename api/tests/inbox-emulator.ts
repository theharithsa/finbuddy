import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, api, db } from './emulator-fixture';

test('personal inbox links a payment once and posts only an accepted split', async () => {
  const [payer, friend, other] = await Promise.all([
    account(undefined, true),
    account(undefined, true),
    account(undefined, true),
  ]);
  const payment = { amount: 1000, description: 'Dinner', date: '2026-12-30', category: 'Food & Dining' };
  const ledger = (uid: string) => db.collection('prod/data/users/' + uid + '/expenses');
  const original = ledger(payer.localId).doc('sms-test');
  await original.set({ ...payment, createdAt: new Date().toISOString() });
  const bill = { key: 'a'.repeat(64), expense: payment };
  const post = (path: string, body: unknown, actor = payer) => api('/inbox/' + path, actor.idToken, 'POST', body);
  assert.equal((await post('bills', bill)).status, 409);
  assert.equal((await post('bills', { ...bill, link: original.id }, friend)).status, 409);
  assert.equal((await post('bills', { ...bill, link: original.id })).status, 200);
  assert.equal((await post('bills', bill)).status, 200);
  assert.equal((await ledger(payer.localId).get()).size, 1);
  const input = { expenseId: original.id, email: friend.email, share: 500, total: 1000, label: 'Dinner' };
  assert.equal((await post('splits', { ...input, share: 1000 })).status, 409);
  const created = await post('splits', input);
  assert.equal(created.status, 200);
  const { id } = (await created.json()) as { id: string };
  const list = async (actor: typeof payer) => {
    const response = await api('/inbox/splits', actor.idToken);
    assert.equal(response.status, 200);
    return (await response.json()) as { id: string; direction: string; state: string }[];
  };
  assert.equal((await list(friend)).find((row) => row.id === id)?.direction, 'received');
  assert.equal((await list(payer)).find((row) => row.id === id)?.direction, 'sent');
  assert.deepEqual(await list(other), []);
  assert.equal((await post('splits', input)).status, 409);
  assert.equal((await post('decision', { id, action: 'accept' }, other)).status, 404);
  assert.equal((await ledger(friend.localId).get()).empty, true);
  assert.equal((await original.get()).get('amount'), 1000);
  const results = await Promise.all([1, 2].map(() => post('decision', { id, action: 'accept' }, friend)));
  for (const result of results) assert.equal(result.status, 200);
  assert.equal((await original.get()).get('amount'), 500);
  const received = await ledger(friend.localId).get();
  assert.equal(received.size, 1);
  assert.equal(received.docs[0].get('amount'), 500);
  assert.equal((await post('decision', { id, action: 'settle' }, payer)).status, 200);
  assert.equal((await list(friend)).find((row) => row.id === id)?.state, 'settled');
  assert.equal((await ledger(friend.localId).get()).size, 1);
  for (const action of ['decline', 'cancel', 'change']) {
    const doc = await ledger(payer.localId).add({ ...payment, createdAt: new Date().toISOString() });
    const invite = await post('splits', { ...input, expenseId: doc.id });
    const request = (await invite.json()) as { id: string };
    if (action === 'change') await doc.update({ amount: 700 });
    else
      assert.equal(
        (await post('decision', { id: request.id, action }, action === 'cancel' ? payer : friend)).status,
        200,
      );
    assert.equal((await post('decision', { id: request.id, action: 'accept' }, friend)).status, 409);
    if (action === 'cancel') {
      const retry = await post('splits', { ...input, expenseId: doc.id });
      assert.equal(retry.status, 200);
      assert.notEqual(((await retry.json()) as { id: string }).id, request.id);
      assert.equal((await post('decision', { id: request.id, action: 'accept' }, friend)).status, 409);
    }
  }
  assert.equal((await ledger(friend.localId).get()).size, 1);
  const separate = { ...bill, key: 'b'.repeat(64), distinct: true };
  const responses = await Promise.all([post('bills', separate), post('bills', separate)]);
  for (const response of responses) assert.equal(response.status, 200);
  const ids = await Promise.all(responses.map(async (r) => ((await r.json()) as { id: string }).id));
  assert.equal(ids[0], ids[1]);
  assert.equal((await ledger(payer.localId).doc(ids[0]).get()).get('amount'), 1000);
});
