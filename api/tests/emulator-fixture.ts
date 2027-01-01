import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { tokenCreated } from '../shared/developer';

const project = 'demo-finbuddy';
const base = `http://127.0.0.1:5001/${project}/asia-south1/finbuddyApi/api/v1`;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
if (![firestoreHost, authHost, storageHost].every((host) => host && /^(127\.0\.0\.1|localhost):\d+$/.test(host))) {
  throw new Error('Run this suite only with the local FinBuddy emulators.');
}
// Direct server imports in inbox tests must use the same isolated demo namespace as the local HTTP handler.
process.env.FUNCTIONS_EMULATOR = 'true';
process.env.FINBUDDY_ENVIRONMENT = 'prod';
const app = initializeApp({ projectId: project, storageBucket: `${project}.appspot.com` });
const db = getFirestore(app);

async function account(claims?: Record<string, unknown>, verify = false) {
  const email = `${randomUUID()}@example.test`;
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'synthetic-account-only', returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  const result = await response.json() as { idToken: string; localId: string };
  if (!claims && !verify) return { ...result, email };
  if (verify) await getAuth(app).updateUser(result.localId, {emailVerified:true});
  if (claims) await getAuth(app).setCustomUserClaims(result.localId, claims);
  const signed = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'synthetic-account-only', returnSecureToken: true }),
  });
  assert.equal(signed.status, 200);
  return {...await signed.json() as { idToken: string; localId: string }, email};
}

function api(path: string, token?: string, method = 'GET', data?: unknown, key?: string, revision?: string) {
  return fetch(`${base}${path}`, {
    method, headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
      ...(key && { 'Idempotency-Key': key }),
      ...(revision && { 'If-Match': revision }),
    },
    ...(data !== undefined && { body: JSON.stringify(data) }),
    signal: AbortSignal.timeout(25_000),
  });
}

async function mint(session: string, access: 'read' | 'read-write', days: 7 | null = 7) {
  const response = await api('/developer/tokens', session, 'POST', { name: 'Emulator test', access, days });
  assert.equal(response.status, 201);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  return tokenCreated.parse(await response.json());
}

export { account, api, app, base, db, firestoreHost, mint, project };
