import { randomUUID } from 'node:crypto';
import { type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { z } from 'zod';
import {
  grantInput,
  inviteInput,
  profileId,
  profileInput,
  profileLimit,
  profileTools,
  type Grant,
  type Profile,
  type ProfileTool,
} from '../shared/profiles';
import { emptyPlan } from '../shared/planning';
import { dataNamespace } from './deployment';
import { ApiError, requestData } from './errors';

export const profileDoc = (db: Firestore, id: string) => db.collection(dataNamespace + '/profiles').doc(id);
const accountDoc = (db: Firestore, uid: string) => db.collection(dataNamespace + '/profileAccounts').doc(uid);
const invites = (db: Firestore) => db.collection(dataNamespace + '/profileInvites');
const book = profileInput.extend({ owner: z.string(), archived: z.boolean(), generation: profileId });
const member = grantInput.extend({
  generation: profileId,
  key: profileId,
  name: z.string(),
  email: z.email().optional(),
});
const invite = inviteInput.extend({
  profileId,
  generation: profileId,
  expiresAt: z.number(),
  profileName: z.string(),
});
type Book = z.infer<typeof book>;
type Person = Pick<DecodedIdToken, 'uid' | 'email' | 'email_verified'> & { name?: unknown };
export const unavailable = () =>
  new ApiError(403, 'profile_access', 'You no longer have access to this profile or tool.');
const displayName = (user: Person) =>
  typeof user.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 100) : 'FinBuddy member';
const verifiedEmail = (user: Person) =>
  user.email_verified === true ? user.email?.trim().toLowerCase() : undefined;
function publicProfile(id: string, profile: Book, role: Profile['role'], tools: ProfileTool[]): Profile {
  return {
    id,
    name: profile.name,
    kind: profile.kind,
    color: profile.color,
    archived: profile.archived,
    role,
    tools,
  };
}
export async function accessTo(db: Firestore, id: string, uid: string, tx?: Transaction) {
  const ref = profileDoc(db, id);
  const docs = tx
    ? await tx.getAll(ref, ref.collection('members').doc(uid))
    : await db.getAll(ref, ref.collection('members').doc(uid));
  const profile = book.safeParse(docs[0].data());
  if (!profile.success || profile.data.archived) throw unavailable();
  if (profile.data.owner === uid)
    return {
      view: publicProfile(id, profile.data, 'owner', [...profileTools]),
      key: profile.data.generation,
    };
  const membership = member.safeParse(docs[1].data());
  if (!membership.success || membership.data.generation !== profile.data.generation) throw unavailable();
  return {
    view: publicProfile(id, profile.data, membership.data.role, membership.data.tools),
    key: membership.data.key,
  };
}
export function permit(view: Profile, tools: ProfileTool[], write: boolean) {
  if ((write && view.role === 'viewer') || tools.some((tool) => !view.tools.includes(tool)))
    throw unavailable();
}
type Slot = { id: string; generation: string };
const slots = z.array(z.object({ id: profileId, generation: profileId })).max(profileLimit - 1);
async function activeSlots(db: Firestore, uid: string, tx: Transaction): Promise<Slot[]> {
  const saved = slots.parse((await tx.get(accountDoc(db, uid))).get('slots') ?? []);
  if (!saved.length) return [];
  const docs = await tx.getAll(...saved.map((slot) => profileDoc(db, slot.id)));
  return saved.filter(
    (slot, i) => docs[i].exists && !docs[i].get('archived') && docs[i].get('generation') === slot.generation,
  );
}
function addSlot(active: Slot[], id: string, generation: string) {
  if (active.some((slot) => slot.id === id)) return active;
  if (active.length >= profileLimit - 1)
    throw new ApiError(
      409,
      'profile_limit',
      'You already have five profiles. Leave or archive one to make room.',
    );
  return [...active, { id, generation }];
}
function owner(profile: Book, uid: string) {
  if (profile.owner !== uid) throw unavailable();
}
async function getBook(db: Firestore, id: string, tx: Transaction): Promise<Book> {
  const result = book.safeParse((await tx.get(profileDoc(db, id))).data());
  if (!result.success) throw unavailable();
  return result.data;
}
export async function createProfile(
  db: Firestore,
  uid: string,
  input: z.infer<typeof profileInput>,
  id: string,
) {
  const ref = profileDoc(db, id);
  const generation = randomUUID();
  return db.runTransaction(async (tx) => {
    const active = await activeSlots(db, uid, tx);
    const previous = await tx.get(ref);
    if (previous.exists) {
      const saved = book.parse(previous.data());
      owner(saved, uid);
      if (saved.archived) throw unavailable();
      return publicProfile(id, saved, 'owner', [...profileTools]);
    }
    const profile = { ...input, owner: uid, archived: false, generation };
    tx.set(accountDoc(db, uid), { slots: addSlot(active, id, generation) });
    tx.create(ref, profile);
    tx.create(ref.collection('planning').doc('current'), { ...emptyPlan(), revision: 1 });
    return publicProfile(id, profile, 'owner', [...profileTools]);
  });
}
export async function editProfile(
  db: Firestore,
  uid: string,
  id: string,
  input: Partial<z.infer<typeof profileInput>> & { archived?: boolean },
  tokenGeneration?: string,
) {
  return db.runTransaction(async (tx) => {
    const profile = await getBook(db, id, tx);
    owner(profile, uid);
    if (tokenGeneration && (profile.archived || profile.generation !== tokenGeneration || input.archived !== undefined)) throw unavailable();
    const ref = profileDoc(db, id);
    if (input.archived !== undefined && input.archived !== profile.archived) {
      const active = (await activeSlots(db, uid, tx)).filter((s) => s.id !== id);
      profile.generation = randomUUID();
      tx.set(accountDoc(db, uid), {
        slots: input.archived ? active : addSlot(active, id, profile.generation),
      });
    }
    const updated = { ...profile, ...input };
    tx.set(ref, updated);
    return publicProfile(id, updated, 'owner', [...profileTools]);
  });
}
export async function directory(db: Firestore, user: Person) {
  const saved = slots.parse((await accountDoc(db, user.uid).get()).get('slots') ?? []);
  const email = verifiedEmail(user);
  const [active, owned, pending] = await Promise.all([
    Promise.all(
      saved.map(async (slot) => {
        try {
          return (await accessTo(db, slot.id, user.uid)).view;
        } catch (err) {
          if (err instanceof ApiError && err.code === 'profile_access') return undefined;
          throw err;
        }
      }),
    ),
    db
      .collection(dataNamespace + '/profiles')
      .where('owner', '==', user.uid)
      .get(),
    email ? invites(db).where('email', '==', email).get() : undefined,
  ]);
  const incoming = await Promise.all(
    (pending?.docs ?? []).map(async (doc) => {
      const data = invite.parse(doc.data());
      if (data.expiresAt <= Date.now()) return;
      const profile = await profileDoc(db, data.profileId).get();
      if (!profile.exists || profile.get('archived') || profile.get('generation') !== data.generation) return;
      return {
        id: doc.id,
        profileId: data.profileId,
        profileName: String(profile.get('name')),
        expiresAt: data.expiresAt,
        role: data.role,
        tools: data.tools,
      };
    }),
  );
  return {
    profiles: active.filter(Boolean),
    invitations: incoming.filter(Boolean),
    archived: owned.docs
      .filter((d) => d.get('archived'))
      .map((d) => publicProfile(d.id, book.parse(d.data()), 'owner', [...profileTools])),
  };
}
function publicInvite(id: string, data: z.infer<typeof invite>) {
  return {
    id,
    profileId: data.profileId,
    profileName: data.profileName,
    role: data.role,
    tools: data.tools,
    expiresAt: data.expiresAt,
  };
}
export async function profileTeam(db: Firestore, uid: string, id: string) {
  const ref = profileDoc(db, id);
  const stored = book.safeParse((await ref.get()).data());
  if (!stored.success) throw unavailable();
  const profile = stored.data;
  owner(profile, uid);
  if (profile.archived) throw unavailable();
  const [members, pending] = await Promise.all([
    ref.collection('members').where('generation', '==', profile.generation).get(),
    invites(db).where('profileId', '==', id).get(),
  ]);
  return {
    members: members.docs.map((d) => ({
      uid: d.id,
      name: d.get('name'),
      role: d.get('role'),
      tools: d.get('tools'),
    })),
    pending: pending.docs
      .filter((d) => d.get('generation') === profile.generation && d.get('expiresAt') > Date.now())
      .map((d) => {
        const data = invite.parse(d.data());
        return { ...publicInvite(d.id, data), email: data.email };
      }),
  };
}
export async function invitePerson(
  db: Firestore,
  user: Person,
  id: string,
  input: z.infer<typeof inviteInput>,
) {
  if (input.email === verifiedEmail(user))
    throw new ApiError(400, 'own_invite', 'You already own this profile.');
  const inviteId = randomUUID();
  return db.runTransaction(async (tx) => {
    const profile = await getBook(db, id, tx);
    owner(profile, user.uid);
    if (profile.archived) throw unavailable();
    const pending = await tx.get(invites(db).where('email', '==', input.email));
    for (const old of pending.docs) if (old.get('profileId') === id) tx.delete(old.ref);
    const data = {
      ...input,
      profileId: id,
      profileName: profile.name,
      generation: profile.generation,
      expiresAt: Date.now() + 7 * 86400000,
    };
    tx.create(invites(db).doc(inviteId), data);
    return publicInvite(inviteId, data);
  });
}
export async function acceptInvite(db: Firestore, user: Person, id: string) {
  const key = randomUUID();
  return db.runTransaction(async (tx) => {
    const ref = invites(db).doc(id);
    const proof = accountDoc(db, user.uid).collection('acceptedInvites').doc(id);
    const email = verifiedEmail(user);
    if (!email) throw unavailable();
    const result = invite.safeParse((await tx.get(ref)).data());
    if (!result.success) {
      const saved = await tx.get(proof);
      if (!saved.exists || saved.get('email') !== email) throw unavailable();
      const access = await accessTo(db, String(saved.get('profileId')), user.uid, tx);
      if (saved.get('membershipKey') !== access.key) throw unavailable();
      return access.view;
    }
    if (result.data.email !== email || result.data.expiresAt <= Date.now()) throw unavailable();
    const data = result.data,
      profile = await getBook(db, data.profileId, tx);
    if (profile.archived || profile.generation !== data.generation || profile.owner === user.uid)
      throw unavailable();
    const active = await activeSlots(db, user.uid, tx);
    tx.set(accountDoc(db, user.uid), { slots: addSlot(active, data.profileId, profile.generation) });
    tx.set(profileDoc(db, data.profileId).collection('members').doc(user.uid), {
      name: displayName(user),
      email,
      generation: data.generation,
      key,
      role: data.role,
      tools: data.tools,
    });
    tx.set(proof, { email, profileId: data.profileId, membershipKey: key });
    tx.delete(ref);
    return publicProfile(data.profileId, profile, data.role, data.tools);
  });
}
export async function revokeInvite(db: Firestore, uid: string, profileId: string, inviteId: string) {
  return db.runTransaction(async (tx) => {
    const profile = await getBook(db, profileId, tx);
    owner(profile, uid);
    const ref = invites(db).doc(inviteId);
    if ((await tx.get(ref)).get('profileId') !== profileId) throw unavailable();
    tx.delete(ref);
  });
}
export async function setMember(db: Firestore, uid: string, id: string, target: string, update?: Grant) {
  return db.runTransaction(async (tx) => {
    const profile = await getBook(db, id, tx);
    if (update || uid !== target) owner(profile, uid);
    if (target === profile.owner || profile.archived) throw unavailable();
    const ref = profileDoc(db, id).collection('members').doc(target);
    const record = await tx.get(ref);
    if (record.get('generation') !== profile.generation) throw unavailable();
    if (update) tx.update(ref, requestData(grantInput, update));
    else {
      const active = await activeSlots(db, target, tx);
      const email = record.get('email');
      const pending =
        typeof email === 'string' ? await tx.get(invites(db).where('email', '==', email)) : undefined;
      for (const invitation of pending?.docs ?? [])
        if (invitation.get('profileId') === id) tx.delete(invitation.ref);
      tx.set(accountDoc(db, target), { slots: active.filter((slot) => slot.id !== id) });
      tx.delete(ref);
    }
  });
}
