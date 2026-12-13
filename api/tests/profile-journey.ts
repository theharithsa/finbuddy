import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { catalogOutput, expenseAppView } from '../src/contracts';
import { tokenCreated } from '../shared/developer';
import { directoryView, inviteView, profileView, teamView } from '../shared/profiles';

export interface ProfileTestAccount {
  uid: string;
  email: string;
  session: string;
}

export async function exerciseProfiles(base: string, owner: ProfileTestAccount, guest: ProfileTestAccount) {
  function call(
    path: string,
    token: string,
    method = 'GET',
    body?: unknown,
    key?: string,
    revision?: string,
  ) {
    return fetch(base + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(key && { 'Idempotency-Key': key }),
        ...(revision && { 'If-Match': revision }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
    });
  }
  async function check(
    path: string,
    token: string,
    expected: number,
    method = 'GET',
    body?: unknown,
    key?: string,
    revision?: string,
  ) {
    const response = await call(path, token, method, body, key, revision);
    assert.equal(
      response.status,
      expected,
      method + ' ' + path.replace(/[a-f0-9-]{28,}/g, '{id}') + ' returned ' + response.status,
    );
    return response;
  }
  const makeProfile = () => ({ id: randomUUID(), name: 'Release studio', kind: 'Business', color: 'jade' });
  const fields = makeProfile();
  const profile = profileView.parse(
    await (await check('/profiles', owner.session, 201, 'POST', fields)).json(),
  );
  const root = '/profiles/' + profile.id;
  assert.equal(profile.id, fields.id);
  assert.equal(profile.color, 'jade');
  assert.deepEqual(profileView.parse(await (await check(root, owner.session, 200)).json()), profile);
  await check(root, guest.session, 403);
  await check(root, owner.session, 400, 'PATCH', {});
  assert.equal(
    profileView.parse(await (await check('/profiles', owner.session, 201, 'POST', fields)).json()).id,
    profile.id,
  );
  const renamed = profileView.parse(await (await check(root, owner.session, 200, 'PATCH', { name: 'Studio books', color: 'ocean' })).json());
  assert.equal(renamed.name, 'Studio books');
  assert.equal(renamed.color, 'ocean');
  assert.equal(renamed.kind, 'Business');
  const list = async (path: string, token: string) =>
    ((await (await check(path, token, 200)).json()) as { items: { id: string }[] }).items;
  assert.deepEqual(await list(root + '/expenses', owner.session), []);
  assert.deepEqual(await (await check(root + '/finvision/goals', owner.session, 200)).json(), []);
  const goalId = randomUUID();
  await check(
    root + '/finvision/goals',
    owner.session,
    200,
    'POST',
    { id: goalId, name: 'Studio reserve', targetPaise: 2000000, targetMonth: '2035-01', allocations: [] },
    undefined,
    '1',
  );
  const reserve = (await (await check(root + '/finvision/goals/' + goalId, owner.session, 200)).json()) as {
    name: string;
  };
  assert.equal(reserve.name, 'Studio reserve');
  await check(root + '/expenses', guest.session, 403);
  const writeToken = async (account: ProfileTestAccount, shared?: string) =>
    tokenCreated.parse(
      await (
        await check('/developer/tokens', account.session, 201, 'POST', {
          name: 'Synthetic profile check',
          access: 'read-write',
          days: 7,
          ...(shared && { profileId: shared }),
        })
      ).json(),
    );
  const privateToken = await writeToken(owner);
  await check(root + '/expenses', privateToken.token, 403);
  const ownerToken = await writeToken(owner, profile.id);
  const brand = profileView.parse(await (await check(root, ownerToken.token, 200, 'PATCH', { color: 'clay' })).json());
  assert.equal(brand.color, 'clay');
  assert.equal(brand.name, renamed.name);
  await check(root, ownerToken.token, 403, 'PATCH', { archived: true });
  await check('/developer/tokens/' + ownerToken.id, owner.session, 204, 'DELETE');
  const inviteMember = async () =>
    inviteView.parse(
      await (
        await check(root + '/invitations', owner.session, 201, 'POST', {
          email: guest.email,
          role: 'editor',
          tools: ['expenses'],
        })
      ).json(),
    );
  const invitation = await inviteMember();
  const acceptPath = '/profiles/invitations/' + invitation.id + '/accept';
  assert.ok(
    invitation.expiresAt > Date.now() + 6 * 86400000 &&
      invitation.expiresAt <= Date.now() + 7 * 86400000 + 60000,
  );
  assert.ok(
    teamView
      .parse(await (await check(root + '/members', owner.session, 200)).json())
      .pending.some((i) => i.email === guest.email),
  );
  assert.ok(
    directoryView
      .parse(await (await check('/profiles', guest.session, 200)).json())
      .invitations.some((i) => i.id === invitation.id),
  );
  await check(acceptPath, owner.session, 403, 'POST');
  await check(acceptPath, guest.session, 200, 'POST');
  await check(acceptPath, guest.session, 200, 'POST');
  await check(root + '/members', guest.session, 403);
  await check(root + '/income', guest.session, 403);
  await check(root + '/finvision', guest.session, 403);
  const scopedToken = await writeToken(guest, profile.id);
  assert.match(scopedToken.token.slice(0, 4), /^fbs_$/);
  await check('/expenses', scopedToken.token, 403);
  const discover = async () => directoryView.parse(await (await check('/profiles', scopedToken.token, 200)).json());
  const detail = profileView.parse(await (await check(root, scopedToken.token, 200)).json());
  assert.equal(detail.role, 'editor');
  assert.deepEqual(detail.tools, ['expenses']);
  assert.deepEqual(await discover(), { profiles: [detail], archived: [], invitations: [] });
  await check(root, privateToken.token, 403);
  await check('/profiles', privateToken.token, 403);
  await check(root, scopedToken.token, 403, 'PATCH', { name: 'Renamed by token' });
  await check(root, guest.session, 403, 'PATCH', { color: 'jade' });
  const appPath = root + '/expense-apps';
  const app = { name: 'Studio Metro', category: 'General' };
  for (const name of ['  Studio  Metro  ', 'studio metro']) {
    assert.deepEqual(expenseAppView.parse(await (await check(appPath, scopedToken.token, 200, 'POST', { name })).json()), app);
  }
  await check(appPath, scopedToken.token, 400, 'POST', { name: 'Bad\u0001Name' });
  const apps = expenseAppView.array().parse(await (await check(appPath, guest.session, 200)).json());
  assert.equal(apps.filter(item => item.name === app.name).length, 1);
  await check(root + '/categories', scopedToken.token, 201, 'POST', { name: 'Studio travel', icon: 'train', color: '#555555' }, randomUUID());
  await check(root + '/people', scopedToken.token, 201, 'POST', { name: 'Studio team', icon: 'person', color: '#555555' }, randomUUID());
  const catalog = catalogOutput.parse(await (await check(root + '/catalog', scopedToken.token, 200)).json());
  assert.ok(catalog.categories.includes('Studio travel') && catalog.people.some(p => p.name === 'Studio team'));
  assert.ok(catalog.platforms.some(p => p.name === app.name));
  const personal = catalogOutput.parse(await (await check('/catalog', privateToken.token, 200)).json());
  assert.ok(!personal.categories.includes('Studio travel') && !personal.people.some(p => p.name === 'Studio team') && !personal.platforms.some(p => p.name === app.name));
  const bytes = Buffer.from('%PDF-1.4\nSynthetic profile receipt\n%%EOF');
  const expense = {
    amount: 1652.29,
    category: 'Food & Dining',
    description: 'Synthetic shared lunch',
    date: '2026-11-30',
    receipt: { name: 'synthetic.pdf', type: 'application/pdf', bytes: bytes.toString('base64') },
  };
  const key = randomUUID();
  const saved = (await (
    await check(root + '/expenses', scopedToken.token, 201, 'POST', expense, key)
  ).json()) as { id: string; date: string; createdBy: string; hasReceipt: boolean };
  assert.ok(saved.createdBy && saved.hasReceipt);
  assert.equal(saved.date, '2026-11-30');
  await check(root + '/expenses', scopedToken.token, 200, 'POST', expense, key);
  const entry = root + '/expenses/' + saved.id;
  const receipt = await check(entry + '/receipt', owner.session, 200);
  assert.match(receipt.headers.get('content-type') ?? '', /application\/pdf/);
  assert.ok(bytes.equals(Buffer.from(await receipt.arrayBuffer())));
  assert.ok((await list(root + '/expenses', guest.session)).some((e) => e.id === saved.id));
  assert.ok(!(await list('/expenses', privateToken.token)).some((e) => e.id === saved.id));
  const memberPath = root + '/members/' + encodeURIComponent(guest.uid);
  await check(memberPath, owner.session, 204, 'PATCH', { role: 'viewer', tools: ['expenses'] });
  await check(entry, scopedToken.token, 403, 'PATCH', { amount: 99 });
  await check(entry, scopedToken.token, 200);
  assert.equal((await discover()).profiles[0].role, 'viewer');
  await check(appPath, scopedToken.token, 403, 'POST', { name: 'Viewer payment' });
  const outstanding = await inviteMember();
  await check(memberPath, owner.session, 204, 'DELETE');
  await check('/profiles', scopedToken.token, 403);
  await check(root, scopedToken.token, 403);
  await check('/profiles/invitations/' + outstanding.id + '/accept', guest.session, 403, 'POST');
  await check(entry + '/receipt', guest.session, 403);
  await check(acceptPath, guest.session, 403, 'POST');
  const again = await inviteMember();
  await check('/profiles/invitations/' + again.id + '/accept', guest.session, 200, 'POST');
  await check(entry, scopedToken.token, 403);
  await check(root, owner.session, 200, 'PATCH', { archived: true });
  await check(entry, guest.session, 403);
  await check(root, owner.session, 200, 'PATCH', { archived: false });
  await check(entry, owner.session, 200);
  await check(entry, guest.session, 403);
  assert.equal(
    teamView.parse(await (await check(root + '/members', owner.session, 200)).json()).members.length,
    0,
  );
  await check(entry, owner.session, 200, 'PATCH', { receipt: null });
  await check(entry + '/receipt', owner.session, 404);
  for (let i = 0; i < 2; i++) await check('/profiles', owner.session, 201, 'POST', makeProfile());
  const remaining = await Promise.all(
    [makeProfile(), makeProfile()].map((data) => call('/profiles', owner.session, 'POST', data)),
  );
  assert.deepEqual(remaining.map((r) => r.status).sort(), [201, 409]);
  assert.equal(
    directoryView.parse(await (await check('/profiles', owner.session, 200)).json()).profiles.length,
    4,
  );
  await check(root, owner.session, 200, 'PATCH', { archived: true });
  const replacement = profileView.parse(
    await (await check('/profiles', owner.session, 201, 'POST', makeProfile())).json(),
  );
  await check(root, owner.session, 409, 'PATCH', { archived: false });
  await check('/profiles/' + replacement.id, owner.session, 200, 'PATCH', { archived: true });
  await check('/developer/tokens/' + privateToken.id, owner.session, 204, 'DELETE');
  await check('/developer/tokens/' + scopedToken.id, guest.session, 204, 'DELETE');
  return [
    'profile-isolation-and-receipt',
    'profile-sharing-and-revocation',
    'profile-api-discovery-and-expense-catalog',
    'profile-limit-and-private-restore',
  ];
}
