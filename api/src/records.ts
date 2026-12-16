import { FieldPath, FieldValue, type DocumentData, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type { UserRecord } from 'firebase-admin/auth';
import { z } from 'zod';
import { applyBillPayment, householdPaths, maxPaise } from '../shared/household';
import { hasControlCharacters, paymentInput, paymentOutput, resource, resourceOutput, type ResourceName } from './contracts';
import { ApiError, requestData } from './errors';
import { DEFAULT_CATEGORIES, getDefaultPeople } from '../shared/catalog';
import { appName, appKey, customApp, expenseAppsCollection, expensePlatforms } from '../shared/expense-apps';
import { digest } from './tokens';
import { financeRoot, recheckWrite, type FinancialScope } from './financial-scope';
import { discardReceipt, sharedReceiptPath, type PreparedReceipt } from './profile-receipts';

import { storageBucket, dataNamespace, environment } from './deployment';

export const receiptBucket = storageBucket;
const maximumSummaryRows = 2000;
export function receiptPath(uid: string, value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    const production = url.origin === 'https://firebasestorage.googleapis.com';
    const emulator = process.env.FUNCTIONS_EMULATOR === 'true' && url.origin === 'http://127.0.0.1:9199';
    if ((!production && !emulator) || url.username || url.password) return;
    const prefix = `/v0/b/${receiptBucket}/o/`;
    if (!url.pathname.startsWith(prefix)) return;
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    const segments = path.split('/');
    if (segments.length === 4 && segments[0] === environment && segments[1] === 'receipts' && segments[2] === uid &&
        segments[3] && segments[3] !== '.' && segments[3] !== '..' && !segments[3].includes('\\') && !hasControlCharacters(segments[3])) return path;
  } catch {
    return;
  }
  return undefined;
}

function ownerCollection(db: Firestore, uid: FinancialScope, collection: string) {
  return financeRoot(db, uid).collection(collection);
}

export async function getExpensePlatforms(db: Firestore, uid: FinancialScope) {
  const snapshot = await ownerCollection(db, uid, expenseAppsCollection).get();
  return expensePlatforms(snapshot.docs.map((item) => item.get('name')));
}

export async function getExpenseCatalog(db: Firestore, scope: FinancialScope) {
  const [platforms, categories, people] = await Promise.all([
    getExpensePlatforms(db, scope),
    ownerCollection(db, scope, resource('categories').collection).select('name').get(),
    ownerCollection(db, scope, resource('people').collection).select('name', 'relationship').get(),
  ]);
  const names = new Set(DEFAULT_CATEGORIES.map((item) => item.name));
  for (const category of categories.docs) {
    const name: unknown = category.get('name');
    if (typeof name === 'string' && name.trim()) names.add(name);
  }
  return {
    categories: [...names], platforms,
    people: [
      ...getDefaultPeople().map(({ id, name, relationship }) => ({ id, name, relationship })),
      ...people.docs.flatMap((doc) => {
        const name: unknown = doc.get('name'), relationship: unknown = doc.get('relationship');
        return typeof name === 'string' ? [{ id: doc.id, name, relationship: typeof relationship === 'string' ? relationship : '' }] : [];
      }),
    ],
  };
}

export async function saveExpenseApp(db: Firestore, scope: FinancialScope, input: string) {
  const name = appName(input);
  if (!name) throw new ApiError(400, 'invalid_request', 'Enter a payment app name of up to 80 characters.');
  const builtin = expensePlatforms([]).find((item) => appKey(item.name) === appKey(name));
  if (builtin) return builtin;
  const item = customApp(name);
  if (!item) throw new ApiError(400, 'invalid_request', 'This payment app name is invalid.');
  const ref = ownerCollection(db, scope, expenseAppsCollection).doc(item.id);
  return db.runTransaction(async (tx) => {
    await recheckWrite(db, scope, tx);
    const saved = await tx.get(ref);
    if (!saved.exists) tx.create(ref, { name });
    return { name: appName(saved.get('name')) || name, category: 'General' };
  });
}

function rememberApp(tx: Transaction, db: Firestore, uid: FinancialScope, resourceName: ResourceName, value: unknown) {
  const item = resourceName === 'expenses' && customApp(value);
  if (item) tx.set(ownerCollection(db, uid, expenseAppsCollection).doc(item.id), { name: item.name });
}

function project(schema: z.ZodObject, value: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(schema.shape).flatMap(([field, property]) => {
    const parsed = property.safeParse(value[field]);
    return parsed.success && parsed.data !== undefined ? [[field, parsed.data]] : [];
  }));
}

function output(name: ResourceName, uid: FinancialScope, id: string, data: DocumentData) {
  return project(resourceOutput(resource(name)), {
    ...data, id, ...(typeof uid === 'string' && name === 'expenses' && {createdBy: undefined, receiptFileName: undefined}), ...(name === 'expenses' ? { hasReceipt: Boolean(typeof uid === 'string' ? receiptPath(uid, data.receiptUrl) : sharedReceiptPath(uid.view.id, data.receiptId)) } : {}),
  });
}

export async function listRecords(db: Firestore, uid: FinancialScope, name: ResourceName | 'bill-payments', limit: number, cursor?: string) {
  const collection = name === 'bill-payments' ? householdPaths.payments : resource(name).collection;
  const ordered = ownerCollection(db, uid, collection).orderBy(FieldPath.documentId());
  const snapshot = await (cursor ? ordered.startAfter(cursor) : ordered).limit(limit + 1).get();
  const items = snapshot.docs.slice(0, limit);
  return {
    items: items.map((item) => name === 'bill-payments'
      ? project(paymentOutput, { ...item.data(), id: item.id })
      : output(name, uid, item.id, item.data())),
    nextCursor: snapshot.size > limit ? items.at(-1)?.id ?? null : null,
  };
}

function recordMissing() { return new ApiError(404, 'not_found', 'That record was not found.'); }
export async function getRecord(db: Firestore, uid: FinancialScope, name: ResourceName, id: string) {
  const data = (await ownerCollection(db, uid, resource(name).collection).doc(id).get()).data();
  if (!data) throw recordMissing();
  return output(name, uid, id, data);
}

export function indiaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format();
}

function validateDates(name: ResourceName, data: Record<string, unknown>) {
  if (name === 'income' && typeof data.date === 'string' && data.date > indiaToday()) {
    throw new ApiError(400, 'invalid_request', 'Income must already have been received.');
  }
}

function templateTotal(data: Record<string, unknown>) {
  return Array.isArray(data.budgets) ? {
    totalBudget: data.budgets.reduce<number>((sum, value: { limit: number }) => sum + Math.round(value.limit * 100), 0) / 100,
  } : {};
}

function defaults(user: UserRecord, name: ResourceName, input: Record<string, unknown>) {
  const createdAt = new Date().toISOString();
  if (resource(name).privateOnly) return {
    createdAt, userId: user.uid, createdBy: user.displayName ?? 'FinBuddy member', isPublic: false,
    ...(name === 'budget-templates' ? { ...templateTotal(input), usageCount: 0 } : {}),
  };
  if (name === 'budgets') return { spent: 0 };
  if (name === 'expenses') return { createdAt };
  if (name === 'bill-templates') return { createdAt, isDefault: false };
  return {};
}

function createJournal(db: Firestore, scope: FinancialScope) {
  const root = typeof scope === 'string' ? db.collection(dataNamespace + '/finbuddyDeveloper').doc(scope) : financeRoot(db, scope);
  return root.collection('creates');
}

function smsJournal(db: Firestore, scope: FinancialScope, id: string) {
  return createJournal(db, scope).doc(digest('android-sms\0' + id));
}

function writeSmsExpense(db: Firestore, tx: Transaction, scope: FinancialScope, id: string, expense: Record<string, unknown>, createdAt: string) {
  const contributor = typeof scope === 'string' ? {} : { createdBy: scope.actorName, createdByUid: scope.actor };
  tx.create(ownerCollection(db, scope, resource('expenses').collection).doc(id), { ...expense, createdAt, ...contributor });
  rememberApp(tx, db, scope, 'expenses', expense.app);
}

export async function saveImportedExpense(db: Firestore, tx: Transaction, scope: FinancialScope, id: string, expense: Record<string, unknown>) {
  const record = ownerCollection(db, scope, resource('expenses').collection).doc(id);
  const operation = smsJournal(db, scope, id);
  const [existing, saved] = await tx.getAll(record, operation);
  if (saved.exists) {
    if (!existing.exists) throw new ApiError(409, 'record_removed', 'This SMS expense has already been removed.');
    return;
  }
  const createdAt = new Date().toISOString();
  if (!existing.exists) writeSmsExpense(db, tx, scope, id, expense, createdAt);
  tx.create(operation, { recordId: id, createdAt });
}

type HistoryExpense = { id: string; expense: Record<string, unknown> & { amount: number } };
export const smsHistoryStatuses = ['added', 'same_amount', 'already_imported', 'removed'] as const;
type HistoryStatus = (typeof smsHistoryStatuses)[number];

export async function saveSmsHistory(db: Firestore, tx: Transaction, scope: FinancialScope, entries: HistoryExpense[]) {
  const expenses = ownerCollection(db, scope, resource('expenses').collection);
  const ids = [...new Set(entries.map(({ id }) => id))];
  const docs = await tx.getAll(...ids.flatMap(id => [expenses.doc(id), smsJournal(db, scope, id)]));
  const present = new Set(ids.filter((_, i) => docs[2 * i].exists));
  const journaled = new Set(ids.filter((_, i) => docs[2 * i + 1].exists));
  const amounts = [...new Set(entries.flatMap(({ id, expense }) =>
    present.has(id) || journaled.has(id) ? [] : [Math.round(expense.amount * 100)]))];
  const matches = await Promise.all(amounts.map(paise => tx.get(expenses
    .where('amount', '>=', (paise - 0.5) / 100)
    .where('amount', '<', (paise + 0.5) / 100)
    .select('amount').limit(1))));
  const occupied = new Set(amounts.filter((_, index) => !matches[index].empty));
  const createdAt = new Date().toISOString();
  return entries.map(({ id, expense }): { id: string; status: HistoryStatus } => {
    const amount = Math.round(expense.amount * 100);
    let status: HistoryStatus;
    if (present.has(id)) status = 'already_imported';
    else if (journaled.has(id)) status = 'removed';
    else if (occupied.has(amount)) status = 'same_amount';
    else {
      writeSmsExpense(db, tx, scope, id, expense, createdAt);
      present.add(id);
      occupied.add(amount);
      status = 'added';
    }
    if (present.has(id) && !journaled.has(id)) {
      tx.create(smsJournal(db, scope, id), { recordId: id, createdAt });
      journaled.add(id);
    }
    return { id, status };
  });
}

export async function createRecord(db: Firestore, user: UserRecord, name: ResourceName, body: unknown, key: string, uid: FinancialScope = user.uid, receipt?: PreparedReceipt) {
  const input = requestData(resource(name).write, body);
  const fingerprint = digest(JSON.stringify(receipt ? [input, receipt.name, receipt.fingerprint] : input));
  const operation = createJournal(db, uid).doc(digest([name, ...(typeof uid === 'string' ? [] : [user.uid]), key].join('\0')));
  const records = ownerCollection(db, uid, resource(name).collection);
  const record = records.doc();
  return db.runTransaction(async (tx) => {
    await recheckWrite(db, uid, tx);
    const previous = (await tx.get(operation)).data();
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw new ApiError(409, 'idempotency_conflict', 'That key was used with different data.');
      const previousRecord = await tx.get(records.doc(previous.recordId as string));
      const data = previousRecord.data();
      if (!data) throw new ApiError(409, 'record_removed', 'The original record was removed. Use a new key for a new record.');
      return { data: output(name, uid, previousRecord.id, data), created: false };
    }
    validateDates(name, input);
    const data = { ...defaults(user, name, input), ...input,
      ...(typeof uid !== 'string' && name === 'expenses' && { createdBy: user.displayName || 'FinBuddy member', createdByUid: user.uid }),
      ...(receipt && { receiptId: receipt.id, receiptFileName: receipt.name }),
    };
    tx.create(record, data);
    rememberApp(tx, db, uid, name, input.app);
    tx.create(operation, { recordId: record.id, fingerprint, createdAt: new Date().toISOString() });
    return { data: output(name, uid, record.id, data), created: true };
  });
}

export async function changeRecord(db: Firestore, uid: FinancialScope, name: ResourceName, id: string, change: { body: unknown } | { delete: true }, receipt?: PreparedReceipt | null) {
  const entry = resource(name);
  const input = 'body' in change ? requestData(entry.write.partial(), change.body) : undefined;
  if (input && !Object.keys(input).length && receipt === undefined) throw new ApiError(400, 'invalid_request', 'Provide at least one field.');
  if (input) validateDates(name, input);
  const ref = ownerCollection(db, uid, entry.collection).doc(id);
  const result = await db.runTransaction(async (tx) => {
    await recheckWrite(db, uid, tx);
    const data = (await tx.get(ref)).data();
    if (!data) throw recordMissing();
    if (entry.privateOnly && data.isPublic === true) {
      throw new ApiError(409, 'shared_record', 'Manage shared records in the FinBuddy workspace.');
    }
    if (typeof uid !== 'string' && data.receiptId && (!input || receipt !== undefined)) {
      tx.set(financeRoot(db, uid).collection('receiptCleanup').doc(data.receiptId), { queued: true });
    }
    if (!input) {
      if (name === 'expenses' && data.receiptUrl) {
        throw new ApiError(409, 'receipt_attached', 'Delete expenses with attachments in the FinBuddy workspace.');
      }
      tx.delete(ref);
      return;
    }
    const updates = name === 'budget-templates' ? { ...input, ...templateTotal(input) } : input;
    const attachment = receipt ? { receiptId: receipt.id, receiptFileName: receipt.name } : receipt === null ? { receiptId: FieldValue.delete(), receiptFileName: FieldValue.delete() } : {};
    tx.update(ref, { ...updates, ...attachment });
    rememberApp(tx, db, uid, name, input.app);
    return output(name, uid, id, { ...data, ...updates, ...attachment });
  });
  if (typeof uid !== 'string') await Promise.allSettled([cleanupReceipts(db, uid)]);
  return result;
}

async function cleanupReceipts(db: Firestore, scope: Exclude<FinancialScope, string>) {
  const queue = await financeRoot(db, scope).collection('receiptCleanup').limit(5).get();
  await Promise.allSettled(queue.docs.map(async item => {
    await discardReceipt(scope.view.id, item.id);
    await item.ref.delete();
  }));
}

export function recordPayment(db: Firestore, uid: FinancialScope, billId: string, input: z.infer<typeof paymentInput>) {
  const bills = ownerCollection(db, uid, householdPaths.bills);
  const payments = ownerCollection(db, uid, householdPaths.payments);
  const expenses = ownerCollection(db, uid, 'expenses');
  return db.runTransaction(async tx => {
    await recheckWrite(db, uid, tx);
    return applyBillPayment({
    readBill: async (id) => (await tx.get(bills.doc(id))).data(),
    readPayment: async (key) => (await tx.get(payments.doc(key))).data(),
    readExpense: async (id) => (await tx.get(expenses.doc(id))).data(),
    linkExpense: (id, key) => { tx.update(expenses.doc(id), { billPaymentKey: key }); },
    createExpense: (id, expense) => { tx.create(expenses.doc(id), { ...expense, ...(typeof uid !== 'string' && { createdByUid: uid.actor, createdBy: uid.actorName }) }); },
    setPayment: (key, payment) => { tx.set(payments.doc(key), payment); },
  }, billId, input.dueDate, input, indiaToday());
  });
}

export async function getReceiptPath(db: Firestore, uid: FinancialScope, id: string) {
  const row = await ownerCollection(db, uid, 'expenses').doc(id).get();
  const path = typeof uid === 'string' ? receiptPath(uid, row.data()?.receiptUrl) : sharedReceiptPath(uid.view.id, row.get('receiptId'));
  if (!path) throw new ApiError(404, 'receipt_not_found', 'No owner-scoped receipt was found.');
  return path;
}

function paise(value: unknown, multiplier = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const amount = Math.round(value * multiplier);
  return amount >= 0 && amount <= maxPaise ? amount : 0;
}

export async function getSummary(db: Firestore, uid: FinancialScope, month: string) {
  const max = maximumSummaryRows + 1;
  const lastDate = new Date(`${month}-01T00:00:00Z`);
  lastDate.setUTCMonth(lastDate.getUTCMonth() + 1, 0);
  const through = lastDate.toISOString().slice(0, 10);
  const dated = (collection: string) => ownerCollection(db, uid, collection).orderBy('date').startAt(`${month}-01`).endAt(`${through}\uf8ff`).limit(max).get();
  const [expenses, income, holdings, budgets] = await Promise.all([
    dated('expenses'), dated(householdPaths.income),
    ownerCollection(db, uid, householdPaths.holdings).limit(max).get(),
    ownerCollection(db, uid, 'budgets').limit(max).get(),
  ]);
  if ([expenses, income, holdings, budgets].some(({ size }) => size > maximumSummaryRows)) {
    throw new ApiError(422, 'summary_limit', 'This summary exceeds the record limit. Use the paginated resources.');
  }
  const byCategory = new Map<string, number>();
  for (const item of expenses.docs) {
    const row = item.data();
    const category = typeof row.category === 'string' && row.category ? row.category : 'Uncategorised';
    byCategory.set(category, (byCategory.get(category) ?? 0) + paise(row.amount, 100));
  }
  const spendingPaise = [...byCategory.values()].reduce((total, amount) => total + amount, 0);
  const incomePaise = income.docs.reduce((total, item) => total + paise(item.data().amountPaise), 0);
  const holdingsPaise = holdings.docs.reduce((total, item) => total + paise(item.data().amountPaise), 0);
  const budgetPaise = budgets.docs.reduce((total, item) => total + paise(item.data().limit, 100), 0);
  return {
    month, currency: 'INR', expenseCount: expenses.size, spendingPaise, incomePaise, holdingsPaise, budgetPaise,
    remainingPaise: incomePaise - spendingPaise,
    spendingByCategory: [...byCategory].map(([category, amountPaise]) => ({ category, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category)),
  };
}
