import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getApp } from 'firebase-admin/app';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { accountCanAccess, firebaseProject } from '../shared/environment';
import { dataNamespace, environment } from './deployment';
import { ApiError, requestData } from './errors';
import { getExpenseCatalog, ownerCollection } from './records';
import { digest } from './tokens';
import { analyse, type Mail } from './mail-analysis';
import { postMail, reconcileSms, checkGrant } from './mail-posting';
import type { Operation } from './openapi';

const origin = environment === 'prod' ? 'https://myfinbuddy.app' : 'https://preprod.myfinbuddy.app';
const collection = (db: Firestore) => db.collection(dataNamespace + '/gmailSync');
const configSchema = z.object({
  clientId: z.string().endsWith('.apps.googleusercontent.com'),
  clientSecret: z.string().min(8),
  key: z.string().regex(/^[0-9a-f]{64}$/),
});
type Config = z.infer<typeof configSchema>;
const connect = z.strictObject({ code: z.string().min(8).max(4096) });
const status = z.object({
  enabled: z.boolean(),
  clientId: z.string().optional(),
  lastRun: z.string().optional(),
  attention: z.boolean(),
  created: z.number(),
  linked: z.number(),
  review: z.number(),
  credited: z.number(),
});
export const gmailOperations: Operation[] = ['status', 'connect', 'sync', 'disconnect'].map((action) => ({
  id: 'gmail-' + action,
  method: action === 'status' ? 'GET' : 'POST',
  path: '/inbox/gmail/' + action,
  tag: 'Expense inbox',
  access: 'session',
  summary: action + ' automatic Gmail receipt import',
  response: status,
  ...(action === 'status' ? {} : { request: action === 'connect' ? connect : z.strictObject({}) }),
}));
function unavailable() {
  return new ApiError(
    503,
    'gmail_unavailable',
    'Automatic Gmail sync is unavailable. You can still import a bill manually.',
  );
}
async function configuration() {
  if (environment !== 'preprod') {
    throw new ApiError(503, 'gmail_unavailable', 'Gmail import is currently limited to pre-production.');
  }
  if (!process.env.K_SERVICE || process.env.FUNCTIONS_EMULATOR) throw unavailable();
  try {
    const cred = await getApp().options.credential!.getAccessToken();
    const url =
      'https://secretmanager.googleapis.com/v1/projects/' +
      firebaseProject +
      '/secrets/finbuddy-gmail-' +
      environment +
      '/versions/latest:access';
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + cred.access_token },
      signal: AbortSignal.timeout(3500),
      redirect: 'error',
    });
    if (!response.ok) throw unavailable();
    const data = (await response.json()) as { payload: { data: string } };
    return configSchema.parse(JSON.parse(Buffer.from(data.payload.data, 'base64').toString()));
  } catch {
    throw unavailable();
  }
}
export function seal(uid: string, token: string, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  cipher.setAAD(Buffer.from(dataNamespace + '/' + uid));
  const content = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64');
}
export function openGrant(uid: string, encrypted: string, key: string) {
  const data = Buffer.from(encrypted, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(dataNamespace + '/' + uid));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString();
}
async function gmail<T>(access: string, path: string): Promise<T> {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
    headers: { Authorization: 'Bearer ' + access },
    signal: AbortSignal.timeout(4500),
    redirect: 'error',
    cache: 'no-store',
  });
  if (!r.ok) throw unavailable();
  return (await r.json()) as T;
}
const counters = () => ({ created: 0, linked: 0, review: 0, credited: 0 });
export async function scanBatch(
  db: Firestore,
  ref: DocumentReference,
  access: string,
  version: string,
  from: number,
  page: string,
  until: number,
) {
  const uid = ref.id;
  const grant = { ref, version };
  const query = new URLSearchParams({
    maxResults: '8',
    q:
      'after:' +
      from +
      ' before:' +
      until +
      ' {subject:receipt subject:invoice subject:bill subject:payment subject:credited subject:order subject:UPI}',
    ...(page ? { pageToken: page } : {}),
  });
  const list = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(
    access,
    'messages?' + query,
  );
  const [catalog, previous] = await Promise.all([
    getExpenseCatalog(db, uid),
    ownerCollection(db, uid, 'expenses').orderBy('createdAt', 'desc').limit(80).get(),
  ]);
  const history = previous.docs.map((d) => ({
    description: String(d.get('description') ?? ''),
    category: String(d.get('category') ?? ''),
  }));
  const counts = counters();
  const ids = list.messages ?? [];
  for (let n = 0; n < ids.length; n += 2) {
    await Promise.all(
      ids.slice(n, n + 2).map(async ({ id }) => {
        const path = 'messages/' + encodeURIComponent(id);
        const mail = await gmail<Mail>(
          access,
          path +
            '?format=full&fields=id,payload(mimeType,headers,body/data,parts(mimeType,body/data,parts(mimeType,body/data)))',
        );
        const proposal = analyse(mail, catalog.categories, history);
        if (!proposal) {
          counts.review++;
          return;
        }
        const result = await postMail(db, uid, digest(uid + '|' + id), proposal, grant);
        if (result !== 'previous') counts[result]++;
      }),
    );
  }
  await reconcileSms(db, uid, grant);
  return { ...counts, page: list.nextPageToken ?? '' };
}
async function sync(db: Firestore, auth: Auth, config: Config, ref: DocumentReference) {
  const now = Date.now();
  const row = await db.runTransaction(async (tx) => {
    const record = (await tx.get(ref)).data();
    if (!record || record.lease > now) return;
    tx.update(ref, { lease: now + 60000, next: now + 60000 });
    return record;
  });
  if (!row) return;
  const grant = { ref, version: row.version };
  try {
    const user = await auth.getUser(ref.id);
    if (
      !user.emailVerified ||
      user.disabled ||
      digest(user.email?.toLowerCase() ?? '') !== row.identity ||
      !accountCanAccess(environment, user.customClaims)
    )
      throw unavailable();
    const client = new OAuth2Client(config.clientId, config.clientSecret, origin);
    client.setCredentials({ refresh_token: openGrant(ref.id, row.encrypted, config.key) });
    const { token } = await client.getAccessToken();
    if (!token) throw unavailable();
    const until = row.until || Math.floor(now / 1000);
    const batch = await scanBatch(db, ref, token, row.version, row.from, row.page, until);
    await db.runTransaction(async (tx) => {
      await checkGrant(tx, grant);
      tx.update(ref, {
        ...batch,
        lease: 0,
        until: batch.page ? until : 0,
        from: batch.page ? row.from : until - 60,
        next: batch.page ? now : now + 15 * 60000,
        attention: false,
        lastRun: new Date().toISOString(),
      });
    });
  } catch {
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).get('version') === row.version)
        tx.update(ref, { attention: true, lease: 0, next: now + 30 * 60000 });
    });
  }
}
export async function gmailRequest(
  db: Firestore,
  auth: Auth,
  session: DecodedIdToken,
  id: string,
  body: unknown,
) {
  const ref = collection(db).doc(session.uid);
  if (id === 'gmail-disconnect') {
    const old = await db.runTransaction(async (tx) => {
      const previous = (await tx.get(ref)).data();
      tx.delete(ref);
      return previous;
    });
    if (old)
      try {
        const config = await configuration();
        await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          body: new URLSearchParams({ token: openGrant(ref.id, old.encrypted, config.key) }),
          signal: AbortSignal.timeout(3000),
          redirect: 'error',
        });
      } catch {
        /* The local grant is already erased. Google connections remains available. */
      }
    return { enabled: false, attention: false, ...counters() };
  }
  if (!session.email_verified || !session.email)
    throw new ApiError(403, 'unverified', 'Verify your email first.');
  // An existing connection can always be disconnected, even during a secret outage.
  if (id === 'gmail-status') {
    const saved = await ref.get();
    if (saved.exists)
      return status.parse({ ...counters(), attention: false, ...saved.data(), enabled: true });
  }
  const config = await configuration();
  if (id === 'gmail-connect') {
    const { code } = requestData(connect, body);
    try {
      const client = new OAuth2Client(config.clientId, config.clientSecret, origin);
      const { tokens } = await client.getToken(code);
      if (
        !tokens.refresh_token ||
        !tokens.access_token ||
        !tokens.scope?.split(' ').includes('https://www.googleapis.com/auth/gmail.readonly')
      )
        throw unavailable();
      const profile = await gmail<{ emailAddress: string }>(tokens.access_token, 'profile');
      if (profile.emailAddress.toLowerCase() !== session.email.toLowerCase()) throw unavailable();
      const now = Date.now();
      await ref.set({
        encrypted: seal(ref.id, tokens.refresh_token, config.key),
        identity: digest(profile.emailAddress.toLowerCase()),
        version: randomBytes(16).toString('hex'),
        from: Math.floor(now / 1000) - 60 * 86400,
        page: '',
        next: now,
        lease: 0,
        attention: false,
        ...counters(),
      });
    } catch {
      throw new ApiError(
        400,
        'gmail_consent',
        'Use your verified Google account and grant offline access. If needed, remove the prior grant in Google connections and reconnect.',
      );
    }
  }
  if (id === 'gmail-sync' || id === 'gmail-connect') await sync(db, auth, config, ref);
  const row = await ref.get();
  return status.parse({
    ...counters(),
    attention: false,
    ...row.data(),
    enabled: row.exists,
    clientId: config.clientId,
  });
}
export async function scheduledGmail(db: Firestore, auth: Auth, authorization?: string) {
  const email = 'finbuddy-gmail-' + environment + '@' + firebaseProject + '.iam.gserviceaccount.com';
  try {
    const verified = await new OAuth2Client().verifyIdToken({
      idToken: authorization?.replace(/^Bearer /, '') ?? '',
      audience: origin + '/api/v1/internal/gmail',
    });
    if (!verified.getPayload()?.email_verified || verified.getPayload()?.email !== email) throw unavailable();
  } catch {
    throw new ApiError(403, 'restricted', 'Invalid scheduler identity.');
  }
  const jobs = await collection(db).where('next', '<=', Date.now()).orderBy('next').limit(4).get();
  if (jobs.size) {
    const config = await configuration();
    await Promise.all(jobs.docs.map((doc) => sync(db, auth, config, doc.ref)));
  }
  return { processed: jobs.size };
}
