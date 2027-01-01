import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { pipeline } from 'node:stream/promises';
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { onRequest, type Request, type Response } from 'firebase-functions/v2/https';
import { BillPaymentError } from '../shared/household';
import { expenseAppInput } from './contracts';
import { documentId, pageQuery, paymentInput, resources, tokenCreate, tokenInfo, type ResourceName } from './contracts';
import { ApiError, requestData } from './errors';
import { backendTelemetryEnabled, environment, isPreProduction, runtimeServiceAccount, telemetryAuthorization, target } from './deployment';
import { finbuddyExpenseAudit } from './expense-events';
import { idempotencyKey, monthQuery, openApi, operations, type Operation } from './openapi';
import { changeRecord, createRecord, getExpenseCatalog, getExpensePlatforms, saveExpenseApp, getReceiptPath, getRecord, getSummary, indiaToday, listRecords, receiptBucket, recordPayment } from './records';
import { serveSwagger } from './swagger';
import { observe, reportFailure } from './telemetry';
import { boundProfile, isApiToken, authenticatePrincipal, authenticate, bearer, createToken, listTokens, requireRecentSignIn, revokeToken, sessionUser } from './tokens';

import { acceptInvite, accessTo, createProfile, directory, editProfile, invitePerson, permit, profileDoc, profileTeam, revokeInvite, setMember, unavailable } from './profile-access';
import { grantInput, inviteInput, inviteView, profileId } from '../shared/profiles';
import { newProfile, resourceTools, updateProfile } from './profile-operations';
import { discardReceipt, prepareReceipt, receiptInput, type PreparedReceipt } from './profile-receipts';
import type { FinancialScope, SharedScope } from './financial-scope';
import { planningDispatch } from './planning-routes';
import { dispatchAndroidOperation, handlesAndroidOperation } from './android/routes';
import { gmailRequest,scheduledGmail } from './gmail-sync';
import { inbox, guestPayment } from './expense-inbox';

const app = initializeApp();
const db = getFirestore(app);
const auth = getAuth(app);
const spec = openApi();
const base = '/api/v1';

function matchPath(template: string, path: string): Record<string,string> | undefined {
  const actual = path.split('/');
  const expected = template.split('/');
  if (expected.length !== actual.length) return;
  const params: Record<string,string> = {};
  for (const [i, part] of expected.entries()) {
    if (part === '{id}' || part === '{profileId}') {
      if (!actual[i]) return;
      params[part.slice(1,-1)] = actual[i];
    } else if (part !== actual[i]) return;
  }
  return params;
}

function decodeId(encoded: string) {
  try {
    return requestData(documentId, decodeURIComponent(encoded));
  } catch {
    throw new ApiError(400, 'invalid_id', 'Use a valid record ID.');
  }
}

function notFound() { return new ApiError(404, 'not_found', 'That API route was not found.'); }

async function sendReceipt(scope: FinancialScope, id: string, response: Response) {
  const path = await getReceiptPath(db, scope, id);
  const bucket = getStorage(app).bucket(receiptBucket);
  const [metadata] = await bucket.file(path).getMetadata().catch((error: unknown) => {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 404) {
      throw new ApiError(404, 'receipt_not_found', 'No owner-scoped receipt was found.');
    }
    throw error;
  });
  const size = Number(metadata.size);
  if (!metadata.generation || !Number.isSafeInteger(size) || size < 1 || size > 10 * 1024 * 1024) {
    throw new ApiError(422, 'receipt_size', 'This receipt cannot be downloaded through the API.');
  }
  const mediaType = typeof scope !== 'string' && /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(metadata.contentType ?? '')
    ? metadata.contentType! : 'application/octet-stream';
  response.set('Content-Security-Policy', 'sandbox').set('Cache-Control', 'private, no-store')
    .set('Content-Disposition', 'attachment; filename="finbuddy-receipt"').type(mediaType);
  await pipeline(bucket.file(path, { generation: metadata.generation }).createReadStream({ decompress: false }), response);
}

function requestBody(request: Request, maxBytes = 32 * 1024): unknown {
  if (!request.is('application/json')) throw new ApiError(415, 'unsupported_media_type', 'Send application/json.');
  if (request.rawBody.length > maxBytes) throw new ApiError(413, 'body_too_large', 'This request exceeds the size limit.');
  return request.body;
}

function queryPage(request: Request) {
  const { limit, cursor } = requestData(pageQuery, request.query);
  return { limit: limit ? Number(limit) : 50, cursor };
}

async function dispatch(operation: Operation, request: Request, response: Response, params: Record<string,string>) {
  const id = params.id ? decodeId(params.id) : '';
  const selected = params.profileId ? requestData(profileId, params.profileId) : '';
  if(operation.id==='guest-payment')return jsonReply(response,200,await guestPayment(db,requestBody(request)));
  if (operation.access === 'public') {
    return jsonReply(response, 200, { status: 'ok' });
  }
  const token = bearer(request.get('Authorization'));
  if(operation.id.startsWith('gmail-')){
    const session=await sessionUser(auth,token);
    return jsonReply(response,200,await gmailRequest(db,auth,session,operation.id,operation.request?requestBody(request):undefined));
  }
  if (operation.id.startsWith('inbox-')) {
    const session = await sessionUser(auth, token);
    return jsonReply(response, 200, await inbox(db, auth, session, operation.id, operation.request ? requestBody(request) : undefined));
  }
  if (handlesAndroidOperation(operation.id)) {
    const session = await sessionUser(auth, token);
    return jsonReply(response, 200, await dispatchAndroidOperation(operation.id, db, session, requestBody(request)));
  }
  if (operation.id === 'profiles-list' && isApiToken(token)) {
    const { membership } = await authenticatePrincipal(db, auth, token, false, false, boundProfile);
    if (!membership) throw unavailable();
    return jsonReply(response, 200, { profiles: [membership.view], archived: [], invitations: [] });
  }
  if (operation.id === 'profiles-update' && isApiToken(token)) {
    const { user, membership } = await authenticatePrincipal(db, auth, token, true, false, selected);
    const fields = requestData(updateProfile, requestBody(request));
    if (membership?.view.role !== 'owner' || fields.archived !== undefined) throw unavailable();
    return jsonReply(response, 200, await editProfile(db, user.uid, selected, fields, membership.key));
  }
  if (operation.id.startsWith('profiles-')) {
    const session = await sessionUser(auth, token);
    const body = operation.request ? requestBody(request) : undefined;
    switch (operation.id) {
      case 'profiles-list': return jsonReply(response, 200, await directory(db, session));
      case 'profiles-create': {
        const { id: newId, ...input } = requestData(newProfile, body);
        return jsonReply(response, 201, await createProfile(db, session.uid, input, newId ?? randomUUID()));
      }
      case 'profiles-update': return jsonReply(response, 200, await editProfile(db,session.uid,selected,requestData(updateProfile, body)));
      case 'profiles-team': return jsonReply(response, 200, await profileTeam(db,session.uid,selected));
      case 'profiles-invite': return jsonReply(response, 201, inviteView.parse(await invitePerson(db,session,selected,requestData(inviteInput,body))));
      case 'profiles-accept': return jsonReply(response, 200, await acceptInvite(db,session,requestData(profileId,id)));
      case 'profiles-cancel': await revokeInvite(db,session.uid,selected,id); break;
      case 'profiles-member-edit': await setMember(db,session.uid,selected,id,requestData(grantInput,body)); break;
      case 'profiles-member-remove': await setMember(db,session.uid,selected,id); break;
      default: throw notFound();
    }
    return jsonReply(response, 204, undefined);
  }
  if (operation.id.startsWith('shared-')) {
    const original = operations.find(op => op.id === operation.id.slice(7));
    const write = operation.method !== 'GET';
    const plan = original?.id.startsWith('planning-') ?? false;
    const principal = isApiToken(token) ? await authenticatePrincipal(db,auth,token,write,plan,selected) : undefined;
    const session = principal ? undefined : await sessionUser(auth,token);
    const actor = principal?.user ?? await auth.getUser(session!.uid);
    const access = principal?.membership ?? await accessTo(db,selected,actor.uid);
    if (operation.id === 'shared-profile-detail') return jsonReply(response, 200, access.view);
    if (!original) throw notFound();
    const required = resourceTools(original);
    permit(access.view,required,write);
    const scope: SharedScope = { ...access, actor: actor.uid, actorName: actor.displayName || 'FinBuddy member', required };
    if (plan) return jsonReply(response,200,await planningDispatch(db,scope,original,id,request.get('If-Match'),request.query,original.request ? requestBody(request) : undefined));
    return financeDispatch(original,request,response,id,actor,scope);
  }
  if (operation.id.startsWith('planning-')) {
    const principal = operation.access === 'session' || !isApiToken(token)
      ? await sessionUser(auth, token)
      : await authenticate(db, auth, token, operation.access === 'planning-write', true);
    const body = operation.request ? requestBody(request) : undefined;
    return jsonReply(response, 200, await planningDispatch(db, principal.uid, operation, id, request.get('If-Match'), request.query, body));
  }
  if (operation.access === 'session') {
    const session = await sessionUser(auth, token);
    if (operation.id === 'list-tokens') {
      return jsonReply(response, 200, await listTokens(db, session.uid));
    }
    if (operation.id === 'create-token') {
      requireRecentSignIn(session);
      const body = requestData(tokenCreate, requestBody(request));
      return jsonReply(response, 201, await createToken(db, session.uid, body));
    }
    await revokeToken(db, session.uid, requestData(tokenInfo.shape.id, id));
    response.status(204);
    return () => response.end();
  }

  const user = await authenticate(db, auth, token, operation.access === 'write');
  return financeDispatch(operation, request, response, id, user, user.uid);
}

async function financeDispatch(operation: Operation, request: Request, response: Response, id: string, user: UserRecord, scope: FinancialScope) {
  switch (operation.id) {
    case 'profile':
      return jsonReply(response, 200, { uid: user.uid, name: user.displayName ?? null, email: user.email ?? null });
    case 'catalog':
      return jsonReply(response, 200, await getExpenseCatalog(db, scope));
    case 'list-apps':
      return jsonReply(response, 200, await getExpensePlatforms(db, scope));
    case 'save-app':
      return jsonReply(response, 200, await saveExpenseApp(db, scope, requestData(expenseAppInput, requestBody(request)).name));
    case 'summary': {
      const { month } = requestData(monthQuery, request.query);
      return jsonReply(response, 200, await getSummary(db, scope, month ?? indiaToday().slice(0, 7)));
    }
    case 'list-payments': {
      const { limit, cursor } = queryPage(request);
      return jsonReply(response, 200, await listRecords(db, scope, 'bill-payments', limit, cursor));
    }
    case 'record-payment':
      return jsonReply(response, 200, await recordPayment(db, scope, id, requestData(paymentInput, requestBody(request))));
    case 'download-receipt':
      await sendReceipt(scope, id, response);
      return;
  }

  const route = operation.path.split('/')[1];
  if (!Object.hasOwn(resources, route)) throw notFound();
  const name = route as ResourceName;
  if (typeof scope !== 'string' && name === 'expenses' && (operation.method === 'POST' || operation.method === 'PATCH')) {
    const body = requestData(z.record(z.string(),z.unknown()),requestBody(request,7 * 1024 * 1024));
    const { receipt, ...fields } = body;
    const key = operation.method === 'POST' ? requestData(idempotencyKey,request.get('Idempotency-Key')) : undefined;
    const attachment = receipt === undefined || receipt === null ? receipt : await prepareReceipt(scope.view.id,requestData(receiptInput,receipt));
    return saveSharedExpense(scope,user,id,fields,key,attachment,response);
  }
  switch (operation.method) {
    case 'GET': {
      if (id) return jsonReply(response, 200, await getRecord(db, scope, name, id));
      const { limit, cursor } = queryPage(request);
      return jsonReply(response, 200, await listRecords(db, scope, name, limit, cursor));
    }
    case 'POST': {
      const key = requestData(idempotencyKey, request.get('Idempotency-Key'));
      const { created, data } = await createRecord(db, user, name, requestBody(request), key, scope);
      return jsonReply(response, created ? 201 : 200, data);
    }
    case 'PATCH':
      return jsonReply(response, 200, await changeRecord(db, scope, name, id, { body: requestBody(request) }));
    case 'DELETE':
      await changeRecord(db, scope, name, id, { delete: true });
      response.status(204);
      return () => response.end();
  }
}

async function saveSharedExpense(scope: SharedScope, user: UserRecord, id: string, fields: Record<string,unknown>, key: string | undefined, receipt: PreparedReceipt | null | undefined, response: Response) {
  try {
    if (key) {
      const saved = await createRecord(db,user,'expenses',fields,key,scope,receipt ?? undefined);
      if (!saved.created && receipt) await discardReceipt(scope.view.id,receipt.id);
      return jsonReply(response,saved.created ? 201 : 200,saved.data);
    }
    return jsonReply(response,200,await changeRecord(db,scope,'expenses',id,{ body:fields },receipt));
  } catch (error) {
    if (receipt) {
      // A lost transaction acknowledgement may mean the new attachment was committed.
      const linked = await profileDoc(db,scope.view.id).collection('expenses').where('receiptId','==',receipt.id).limit(1).get();
      if (linked.empty) await discardReceipt(scope.view.id,receipt.id);
    }
    throw error;
  }
}

function jsonReply(response: Response, status: number, body: unknown) {
  response.status(status);
  return () => response.json(body);
}

function errorReply(error: unknown, response: Response, operation: string) {
  if (response.headersSent || response.destroyed) {
    reportFailure(operation);
    response.destroy();
    return;
  }
  const known = error instanceof ApiError ? error : error instanceof BillPaymentError
    ? new ApiError({ missing: 404, conflict: 409, invalid: 400 }[error.kind], `bill_${error.kind}`, error.message)
    : new ApiError(500, 'server_error', 'FinBuddy could not complete this request.');
  if (known.status === 500) reportFailure(operation);
  if (known.status === 401) response.set('WWW-Authenticate', 'Bearer');
  response.locals.finbuddyErrorType = known.code;
  return jsonReply(response, known.status, { error: { code: known.code, message: known.message } });
}

const finbuddyApi = onRequest({
  serviceAccount: runtimeServiceAccount,
  region: 'asia-south1', invoker: 'public', maxInstances: isPreProduction ? 1 : 4, concurrency: 20,
  timeoutSeconds: 30, memory: '256MiB', secrets: backendTelemetryEnabled ? [telemetryAuthorization] : [],
}, async (request, response) => {
  response.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'X-FinBuddy-Environment': environment });
  const source = process.env.FINBUDDY_BUILD_COMMIT;
  if (source && /^[a-f0-9]{40}$/.test(source)) response.set('X-FinBuddy-Revision', source);
  const path = request.path.startsWith(`${base}/`) ? request.path.slice(base.length) : '';
  if (request.method === 'GET') {
    try {
      if (path === '/openapi.json') {
        response.json(spec);
        return;
      }
      if (await serveSwagger(path, response)) return;
    } catch (error) {
      errorReply(error, response, 'swagger')?.();
      return;
    }
  }
  if(path==='/internal/gmail' && request.method==='POST'){
    try{jsonReply(response,200,await scheduledGmail(db,auth,request.get('Authorization')))();}
    catch(error){errorReply(error,response,'gmail-scheduler')?.();}
    return;
  }
  for (const operation of operations) {
    if (operation.method !== request.method) continue;
    const match = matchPath(operation.path, path);
    if (match === undefined) continue;
    const reply = await observe(operation.method, `${base}${operation.path}`, request.headers, () => ({
      status: response.statusCode, errorType: response.locals.finbuddyErrorType,
    }), async () => {
      try {
        return await dispatch(operation, request, response, match);
      } catch (error) {
        return errorReply(error, response, operation.id);
      }
    });
    try {
      reply?.();
    } catch (error) {
      errorReply(error, response, operation.id)?.();
    }
    return;
  }
  errorReply(notFound(), response, 'unknown')?.();
});

// The scoped deployment exposes only the selected environment's two entrypoints.
// Missing live environment configuration fails before function discovery or execution.
module.exports = { [target.api]: finbuddyApi, ...(finbuddyExpenseAudit ? { [target.audit]: finbuddyExpenseAudit } : {}) };
