import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Auth, DecodedIdToken, UserRecord } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { documentId, tokenCreate, tokenInfo } from './contracts';
import { ApiError } from './errors';
import { accountCanAccess } from '../shared/environment';
import { accessTo, unavailable } from './profile-access';
import { dataNamespace, environment } from './deployment';

const maxTokens = 10;
export const isApiToken = (value: string) => value.startsWith('fbp_') || value.startsWith('fbs_');
const tokenPattern = /^fb[ps]_([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/;
const storedToken = tokenInfo.extend({ owner: documentId, membershipKey: z.uuid().optional(), digest: z.string().regex(/^[a-f0-9]{64}$/) });
const ownerTokens = z.object({ tokens: z.array(tokenInfo).max(maxTokens) });
type Token = z.infer<typeof tokenInfo>;

function isExpired(token: Token, now: number): boolean {
  return token.expiresAt !== null && Date.parse(token.expiresAt) <= now;
}

function invalidToken() {
  return new ApiError(401, 'invalid_token', 'Provide an active FinBuddy API token.');
}

export function bearer(header: string | undefined): string {
  const match = header?.match(/^Bearer ([^\s,]{1,4096})$/i);
  if (!match) throw invalidToken();
  return match[1];
}

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function sessionUser(auth: Auth, token: string): Promise<DecodedIdToken> {
  if (token.split('.').length !== 3) throw new ApiError(401, 'sign_in_required', 'Sign in with your account to use this operation.');
  try {
    const session = await auth.verifyIdToken(token, true);
    if (!documentId.safeParse(session.uid).success) throw new Error('Invalid UID');
    if (!accountCanAccess(environment, session)) throw new Error('Account cannot use this environment');
    return session;
  } catch {
    throw new ApiError(401, 'sign_in_required', 'Sign in with your account to use this operation.');
  }
}

export function requireRecentSignIn(session: DecodedIdToken, now = Date.now()): void {
  if (now - session.auth_time * 1000 > 15 * 60 * 1000) {
    throw new ApiError(403, 'recent_sign_in_required', 'Sign out and sign back in before generating an API token.');
  }
}

export const boundProfile = Symbol('token-bound profile');

export async function authenticatePrincipal(db: Firestore, auth: Auth, token: string, write: boolean, planning = false, profileId?: string | typeof boundProfile) {
  const parts = tokenPattern.exec(token);
  if (!parts) throw invalidToken();
  const row = storedToken.safeParse((await tokenLookup(db, token.startsWith('fbs_')).doc(parts[1]).get()).data());
  if (!row.success || isExpired(row.data, Date.now()) ||
      !timingSafeEqual(Buffer.from(row.data.digest, 'hex'), Buffer.from(digest(token), 'hex'))) throw invalidToken();
  const selected = profileId === boundProfile ? row.data.profileId : profileId;
  if (row.data.profileId !== selected || (profileId === boundProfile && !selected)) throw unavailable();
  const membership = selected ? await accessTo(db, selected, row.data.owner) : undefined;
  if (membership && membership.key !== row.data.membershipKey) throw unavailable();
  if (planning && row.data.planning !== true) throw new ApiError(403, 'planning_scope_required', 'This token needs explicit planning access.');
  if (write && row.data.access !== 'read-write') {
    throw new ApiError(403, 'insufficient_access', 'This API token is read-only.');
  }
  let user: UserRecord;
  try {
    user = await auth.getUser(row.data.owner);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'auth/user-not-found') throw invalidToken();
    throw error;
  }
  if (user.disabled || !accountCanAccess(environment, user.customClaims)
      || Date.parse(user.tokensValidAfterTime ?? '') > Date.parse(row.data.createdAt)) throw invalidToken();
  return { user, membership };
}

export async function authenticate(db: Firestore, auth: Auth, token: string, write: boolean, planning = false): Promise<UserRecord> {
  return (await authenticatePrincipal(db, auth, token, write, planning)).user;
}

function readTokens(value: unknown): Token[] {
  return value === undefined ? [] : ownerTokens.parse(value).tokens;
}
function active(tokens: Token[], now: number): Token[] {
  return tokens.filter((token) => !isExpired(token, now));
}

function tokenLookup(db: Firestore, shared: boolean) {
  return db.collection(dataNamespace + (shared ? '/finbuddyProfileTokens' : '/finbuddyApiTokens'));
}
function tokenLists(db: Firestore, uid: string) {
  return [
    db.collection(dataNamespace + '/finbuddyDeveloper').doc(uid),
    db.collection(dataNamespace + '/profileAccounts').doc(uid).collection('tokenLists').doc('issued'),
  ] as const;
}
export async function listTokens(db: Firestore, uid: string): Promise<Token[]> {
  const docs = await db.getAll(...tokenLists(db, uid));
  return active(docs.flatMap(doc => readTokens(doc.data())), Date.now());
}

export async function createToken(db: Firestore, uid: string, input: z.infer<typeof tokenCreate>) {
  const shared = input.profileId !== undefined;
  const id = randomBytes(16).toString('hex');
  const token = (shared ? 'fbs_' : 'fbp_') + id + '.' + randomBytes(32).toString('base64url');
  const now = Date.now();
  const info: Token = {
    id, name: input.name, access: input.access, createdAt: new Date(now).toISOString(),
    expiresAt: input.days === null ? null : new Date(now + input.days * 86400000).toISOString(),
    ...(input.profileId && { profileId: input.profileId }), ...(input.planning && { planning: true }),
  };
  await db.runTransaction(async tx => {
    const grant = input.profileId ? await accessTo(db, input.profileId, uid, tx) : undefined;
    if (grant && ((input.access === 'read-write' && grant.view.role === 'viewer') || (input.planning && !grant.view.tools.includes('finvision')))) throw unavailable();
    const docs = await tx.getAll(...tokenLists(db, uid));
    const all = docs.map(doc => readTokens(doc.data()));
    if (active(all.flat(), now).length >= maxTokens) throw new ApiError(409, 'token_limit', 'Revoke a token before creating another.');
    for (const [index, tokens] of all.entries()) {
      const current = active(tokens, now);
      const profileList = index === 1;
      for (const expired of tokens.filter(t => isExpired(t, now))) tx.delete(tokenLookup(db, profileList).doc(expired.id));
      if (profileList === shared) current.unshift(info);
      if (profileList === shared || current.length !== tokens.length) tx.set(docs[index].ref, {tokens:current});
    }
    tx.create(tokenLookup(db, shared).doc(id), { ...info, owner: uid, ...(grant && { membershipKey: grant.key }), digest: digest(token) });
  });
  return { ...info, token };
}

export async function revokeToken(db: Firestore, uid: string, id: string): Promise<void> {
  await db.runTransaction(async tx => {
    const docs = await tx.getAll(...tokenLists(db, uid));
    for (const [index, doc] of docs.entries()) {
      const tokens = readTokens(doc.data());
      if (!tokens.some(token => token.id === id)) continue;
      tx.delete(tokenLookup(db, index === 1).doc(id));
      tx.set(doc.ref, {tokens:tokens.filter(token => token.id !== id)});
    }
  });
}
