import { allocate } from '../shared/split-allocation';
import { z } from 'zod';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { householdPaths } from '../shared/household';
import { day, documentId, expenseWrite } from './contracts';
import { dataNamespace } from './deployment';
import { ApiError, requestData } from './errors';
import type { Operation } from './openapi';
import { createJournal, indiaToday, ownerCollection, rememberApp } from './records';
import { digest } from './tokens';

const money = expenseWrite.shape.amount;
const bill = z.strictObject({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  expense: expenseWrite,
  link: documentId.optional(),
  distinct: z.boolean().optional(),
});
const vpa = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]{2,128}@[a-zA-Z0-9.-]{2,64}$/);
const code = z.string().regex(/^[a-f0-9]{64}$/);
const guest = z.strictObject({ code });
const invite = z.strictObject({
  expenseId: documentId,
  payTo: vpa.optional(),
  friendUpi: vpa.optional(),
  total: money,
  share: money,
  email: z.email().max(254),
  label: z.string().trim().min(1).max(80),
});
const group = invite.omit({ email: true, share: true, friendUpi: true }).extend({
  mode: z.enum(['equal', 'percent', 'amount']),
  friends: z
    .array(invite.pick({ email: true, friendUpi: true }).extend({ value: z.number().optional() }))
    .min(1)
    .max(20),
});
const answer = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  action: z.enum(['decline', 'cancel', 'settle']),
  paidOn: day.optional(),
  offline: z.boolean().optional(),
  incomeId: documentId.optional(),
  distinct: z.boolean().optional(),
});
const state = z.enum(['pending', 'accepted', 'declined', 'cancelled', 'settled']);
const splitView = z.object({
  id: z.string(),
  source: documentId.optional(),
  direction: z.enum(['sent', 'received']),
  other: z.string(),
  label: z.string(),
  total: money,
  share: money,
  date: z.string(),
  state,
  guestCode: code.optional(),
  paidOn: day.optional(),
  offline: z.boolean().optional(),
  incomeId: documentId.optional(),
});
const saved = z.object({ id: z.string() });

export const inboxOperations: Operation[] = [
  {
    id: 'inbox-claim',
    method: 'POST',
    path: '/inbox/claim',
    tag: 'Expense inbox',
    access: 'session',
    summary: 'Import outstanding shares for the verified account',
    request: z.strictObject({}),
    response: z.object({ count: z.number() }),
  },
  {
    id: 'guest-payment',
    method: 'POST',
    path: '/inbox/guest',
    tag: 'Expense inbox',
    access: 'public',
    summary: 'Read a temporary guest payment request with its private code',
    request: guest,
    response: z.object({ share: money, label: z.string(), payTo: vpa.optional(), date: day }),
  },
  {
    id: 'inbox-bill',
    method: 'POST',
    path: '/inbox/bills',
    tag: 'Expense inbox',
    access: 'session',
    summary: 'Save a reviewed bill once or link it to an existing personal expense',
    request: bill,
    response: saved.extend({ result: z.enum(['linked', 'created', 'previous']) }),
  },
  {
    id: 'inbox-list',
    method: 'GET',
    path: '/inbox/splits',
    tag: 'Expense inbox',
    access: 'session',
    summary: 'List your incoming and outgoing personal expense splits',
    response: z.array(splitView),
  },
  {
    id: 'inbox-invite',
    method: 'POST',
    path: '/inbox/splits',
    tag: 'Expense inbox',
    access: 'session',
    summary:
      'Split a payment by amount, equal shares or percentages. Friend values exclude the payer’s remainder.',
    request: z.union([invite, group]),
    response: saved,
  },
  {
    id: 'inbox-answer',
    method: 'POST',
    path: '/inbox/decision',
    tag: 'Expense inbox',
    access: 'session',
    summary: 'Dispute a share, cancel a request or reconcile repayment income',
    request: answer,
    response: saved,
  },
];

function conflict(message: string): never {
  throw new ApiError(409, 'expense_conflict', message);
}

export async function importBill(db: Firestore, uid: string, input: z.infer<typeof bill>) {
  const { key, expense, link } = input;
  const journal = createJournal(db, uid).doc(digest('gmail:' + key));
  const ledger = ownerCollection(db, uid, 'expenses');
  const target = link ? ledger.doc(link) : ledger.doc();
  return db.runTransaction(async (tx) => {
    const previous = await tx.get(journal);
    if (previous.exists) {
      const id = String(previous.get('recordId'));
      if (!(await tx.get(ledger.doc(id))).exists)
        conflict('The linked expense was deleted. Review your ledger before adding it manually.');
      return { id, result: 'previous' };
    }
    const createdAt = new Date().toISOString();
    if (link) {
      const current = await tx.get(target);
      if (!current.exists || current.get('amount') !== expense.amount)
        conflict('The payment changed. Review the match again.');
    } else {
      if (!input.distinct) {
        const matches = await tx.get(
          ledger.where('amount', '==', expense.amount).where('date', '==', expense.date).limit(1),
        );
        if (!matches.empty) conflict('A similar payment exists. Link it or confirm a separate purchase.');
      }
      tx.create(target, { ...expense, createdAt });
      rememberApp(tx, db, uid, 'expenses', expense.app);
    }
    tx.create(journal, { recordId: target.id, createdAt });
    return { id: target.id, result: link ? 'linked' : 'created' };
  });
}

// Link expiry affects unauthenticated payment access only. Claims have no link deadline.
function activeGuestLink(state: string, createdAt: string): boolean {
  const expiresAt = Date.parse(createdAt) + 30 * 86_400_000;
  return (state === 'pending' || state === 'accepted') && Date.now() < expiresAt;
}

export async function inbox(
  db: Firestore,
  auth: Auth,
  session: DecodedIdToken,
  operation: string,
  body: unknown,
) {
  const uid = session.uid;
  if (operation === 'inbox-bill') return importBill(db, uid, requestData(bill, body));
  if (!session.email_verified || !session.email)
    throw new ApiError(403, 'unverified', 'Verify your email before using splits.');
  const email = session.email.toLowerCase();
  const splits = db.collection(dataNamespace + '/expenseSplits');
  if (operation === 'inbox-claim') {
    const account = await auth.getUser(uid);
    if (!account.emailVerified || account.email?.toLowerCase() !== email || account.disabled)
      throw new ApiError(403, 'unverified', 'Sign in again.');
    const waiting = await splits.where('waitingFor', '==', digest(email)).limit(30).get();
    let count = 0;
    for (const doc of waiting.docs) {
      const added = await db.runTransaction(async (tx) => {
        const row = (await tx.get(doc.ref)).data();
        if (
          !row ||
          !row.waitingFor ||
          row.recipient !== email ||
          row.sender === uid ||
          (row.recipientUid && row.recipientUid !== uid) ||
          !['pending', 'settled'].includes(row.state)
        )
          return false;
        if (row.state === 'pending') {
          const source = ownerCollection(db, row.sender, 'expenses').doc(row.source);
          if (!(await tx.get(source)).updateTime?.isEqual(row.version)) return false;
        }
        const dest = ownerCollection(db, uid, 'expenses').doc('share-' + doc.id);
        const expense = {
          amount: row.share,
          category: 'Other',
          description: row.label,
          date: row.date,
          createdAt: new Date().toISOString(),
        };
        tx.create(dest, expense);
        tx.update(doc.ref, {
          waitingFor: null,
          recipientUid: uid,
          ...(row.state === 'pending' ? { state: 'accepted' } : {}),
          posted: expense,
        });
        return true;
      });
      if (added) count++;
    }
    return { count };
  }
  if (operation === 'inbox-list') {
    const [sent, received] = await Promise.all([
      splits.where('sender', '==', uid).get(),
      splits.where('recipientUid', '==', uid).get(),
    ]);
    return [...sent.docs, ...received.docs].flatMap((doc) => {
      const row = doc.data();
      const own = row.sender === uid;
      if (!own && row.recipient !== email) return [];
      return [
        splitView.parse({
          ...row,
          guestCode: own && activeGuestLink(row.state, row.createdAt) ? row.guestCode : undefined,
          source: own ? row.source : undefined,
          incomeId: own ? row.incomeId : undefined,
          id: doc.id,
          direction: own ? 'sent' : 'received',
          other: own ? row.recipient : row.from,
        }),
      ];
    });
  }
  if (operation === 'inbox-invite') {
    const input = requestData(z.union([invite, group]), body);
    const friends =
      'friends' in input
        ? input.friends
        : [{ email: input.email, value: input.share, friendUpi: input.friendUpi }];
    const recipients = friends.map((f) => f.email.toLowerCase());
    const parts = allocate(
      input.total,
      'mode' in input ? input.mode : 'amount',
      friends.map((f) => f.value ?? 0),
    );
    if (
      !parts ||
      input.expenseId.startsWith('share-') ||
      recipients.includes(email) ||
      new Set(recipients).size !== friends.length
    )
      throw new ApiError(
        409,
        'split_invalid',
        'Use different friends and leave at least one paise for everyone, including yourself.',
      );
    const source = ownerCollection(db, uid, 'expenses').doc(input.expenseId);
    // Never reveal whether the address has an account. A new guest must verify the invited email before claiming a share.
    const { users } = await auth.getUsers(recipients.map((email) => ({ email })));
    const refs = recipients.map(() => splits.doc(digest(splits.doc().id)));
    const lock = createJournal(db, uid).doc(digest('split:' + source.path));

    const day = new Date().toISOString().slice(0, 10);
    const quota = createJournal(db, uid).doc(digest('invites:' + day));
    return db.runTransaction(async (tx) => {
      const [payment, prior, usage] = await tx.getAll(source, lock, quota);
      const count = Number(usage.get('count') ?? 0);
      if (count + friends.length > 20) throw new ApiError(429, 'invite_limit', 'Try again tomorrow.');
      if (prior.exists) conflict('This payment already has a split request.');
      if (!payment.exists || payment.get('amount') !== input.total || payment.get('billPaymentKey')) {
        conflict('Choose an unchanged expense that is not linked to a bill.');
      }
      const date = requestData(expenseWrite.shape.date, payment.get('date'));
      if (date > indiaToday()) conflict('Choose a completed payment.');
      tx.set(quota, { count: count + friends.length });
      tx.create(lock, { recordId: refs[0].id, remaining: friends.length });
      refs.forEach((ref, i) => {
        const recipient = recipients[i];
        const friend = users.find((u) => u.email?.toLowerCase() === recipient);
        const recipientUid =
          friend?.emailVerified && !friend.disabled && friend.uid !== uid ? friend.uid : null;
        tx.create(ref, {
          recipientUid,
          waitingFor: digest(recipient),
          guestCode: digest(splits.doc().id),
          payTo: input.payTo ?? null,
          friendUpi: friends[i].friendUpi?.toLowerCase() ?? null,
          sender: uid,
          from: email,
          recipient,
          date,
          label: input.label,
          total: input.total,
          share: parts[i + 1] / 100,
          source: source.id,
          version: payment.updateTime!,
          state: 'pending',
          createdAt: new Date().toISOString(),
        });
      });
      return { id: refs[0].id };
    });
  }
  const decision = requestData(answer, body);
  const { id, action } = decision;
  const ref = splits.doc(id);
  return db.runTransaction(async (tx) => {
    const row = (await tx.get(ref)).data();
    if (
      !row ||
      (action === 'decline'
        ? row.recipientUid !== uid || row.recipient !== email || row.sender === uid
        : row.sender !== uid)
    )
      throw new ApiError(404, 'unavailable', 'Split not available.');
    const next = { cancel: 'cancelled', decline: 'declined', settle: 'settled' }[action];
    if (row.state === next) return { id };
    if (action === 'cancel' && row.posted)
      conflict('Your friend has this share. Ask them to remove it first.');
    if (
      !['pending', 'accepted'].includes(row.state) &&
      !(action === 'decline' && row.state === 'settled' && row.posted)
    )
      conflict('This split has changed.');
    const source = ownerCollection(db, row.sender, 'expenses').doc(row.source);
    if (action === 'settle') {
      if (!(await tx.get(source)).updateTime?.isEqual(row.version))
        conflict('The original payment changed. Review it first.');
      const income = ownerCollection(db, uid, householdPaths.income);
      const credit = income.doc(decision.incomeId ?? 'repayment-' + id);
      const amountPaise = Math.round(row.share * 100);
      const lock = createJournal(db, uid).doc(digest('credit:' + credit.path));
      if ((await tx.get(lock)).exists) conflict('That income is already linked.');
      let date = decision.paidOn ?? indiaToday();
      if (decision.incomeId) {
        const existing = await tx.get(credit);
        if (!existing.exists || existing.get('amountPaise') !== amountPaise)
          conflict('Choose income matching the share.');
        date = existing.get('date');
      } else {
        const similar = await tx.get(
          income.where('amountPaise', '==', amountPaise).where('date', '==', date).limit(1),
        );
        if (!similar.empty && !decision.distinct)
          conflict('Link the existing income or confirm another transfer.');
        const prefix = decision.offline ? 'Offline repayment - ' : 'Repayment - ';
        tx.create(credit, { amountPaise, date, name: (prefix + row.label).slice(0, 80) });
      }
      if (!day.safeParse(date).success || date < row.date || date > indiaToday())
        conflict('Check the payment date.');
      tx.create(lock, { recordId: id });
      tx.update(ref, { state: next, incomeId: credit.id, paidOn: date, offline: decision.offline === true });
    } else {
      const paymentLock = createJournal(db, row.sender).doc(digest('split:' + source.path));
      const remaining = Number((await tx.get(paymentLock)).get('remaining') ?? 1);
      if (row.posted) {
        const expense = ownerCollection(db, row.recipientUid, 'expenses').doc('share-' + id);
        const item = await tx.get(expense);
        if (item.exists) {
          if (!item.createTime?.isEqual(item.updateTime!))
            conflict('The split expense was edited. Review it before removing the split.');
          tx.delete(expense);
        }
      }
      if (row.state !== 'settled') {
        if (remaining > 1) tx.update(paymentLock, { remaining: remaining - 1 });
        else tx.delete(paymentLock);
      }
      tx.update(ref, {
        state: row.state === 'settled' ? 'settled' : next,
        posted: null,
        waitingFor: null,
        recipientUid: row.state === 'settled' ? null : row.recipientUid,
      });
    }
    return { id };
  });
}

export async function guestPayment(db: Firestore, body: unknown) {
  const input = requestData(guest, body);
  const found = await db
    .collection(dataNamespace + '/expenseSplits')
    .where('guestCode', '==', input.code)
    .limit(1)
    .get();
  const row = found.docs[0]?.data();
  if (!row || !activeGuestLink(row.state, row.createdAt))
    throw new ApiError(404, 'unavailable', 'This request has ended.');
  return { date: row.date, share: row.share, label: row.label, payTo: row.payTo ?? undefined };
}
