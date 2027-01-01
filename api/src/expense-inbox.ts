import { z } from 'zod';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { documentId, expenseWrite } from './contracts';
import { dataNamespace } from './deployment';
import { ApiError, requestData } from './errors';
import type { Operation } from './openapi';
import { createJournal, ownerCollection, rememberApp } from './records';
import { digest } from './tokens';

const money = expenseWrite.shape.amount;
const bill = z.strictObject({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  expense: expenseWrite,
  link: documentId.optional(),
  distinct: z.boolean().optional(),
});
const invite = z.strictObject({
  expenseId: documentId,
  total: money,
  share: money,
  email: z.email().max(254),
  label: z.string().trim().min(1).max(80),
});
const answer = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  action: z.enum(['accept', 'decline', 'cancel', 'settle']),
});
const state = z.enum(['pending', 'accepted', 'declined', 'cancelled', 'settled']);
const splitView = z.object({
  id: z.string(),
  direction: z.enum(['sent', 'received']),
  other: z.string(),
  label: z.string(),
  total: money,
  share: money,
  date: z.string(),
  state,
});
const saved = z.object({ id: z.string() });
export const inboxOperations: Operation[] = [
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
    summary: 'Request a share of an existing payment from a verified email address',
    request: invite,
    response: saved,
  },
  {
    id: 'inbox-answer',
    method: 'POST',
    path: '/inbox/decision',
    tag: 'Expense inbox',
    access: 'session',
    summary: 'Accept or decline a split, cancel an invitation or mark repayment received',
    request: answer,
    response: saved,
  },
];

function conflict(message: string): never {
  throw new ApiError(409, 'expense_conflict', message);
}

async function importBill(db: Firestore, uid: string, input: z.infer<typeof bill>) {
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

export async function inbox(db: Firestore, auth: Auth, session: DecodedIdToken, operation: string, body: unknown) {
  const uid = session.uid;
  if (operation === 'inbox-bill') return importBill(db, uid, requestData(bill, body));
  if (!session.email_verified || !session.email)
    throw new ApiError(403, 'unverified', 'Verify your email before using splits.');
  const email = session.email.toLowerCase();
  const splits = db.collection(dataNamespace + '/expenseSplits');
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
          id: doc.id,
          direction: own ? 'sent' : 'received',
          other: own ? row.recipient : row.from,
        }),
      ];
    });
  }
  if (operation === 'inbox-invite') {
    const input = requestData(invite, body);
    const recipient = input.email.toLowerCase();
    if (recipient === email || input.share >= input.total)
      conflict('Choose another person and a share smaller than the payment.');
    const source = ownerCollection(db, uid, 'expenses').doc(input.expenseId);
    // Never reveal whether the address has an account. A later signup cannot inherit an invitation.
    const { users } = await auth.getUsers([{ email: recipient }]);
    const friend = users[0];
    const recipientUid = friend?.emailVerified && !friend.disabled && friend.uid !== uid ? friend.uid : null;
    const lock = createJournal(db, uid).doc(digest('split:' + source.path));
    const ref = splits.doc(digest(splits.doc().id));
    const day = new Date().toISOString().slice(0, 10);
    const quota = createJournal(db, uid).doc(digest('invites:' + day));
    return db.runTransaction(async (tx) => {
      const [payment, prior, usage] = await tx.getAll(source, lock, quota);
      const count = Number(usage.get('count') ?? 0);
      if (count >= 20) throw new ApiError(429, 'invite_limit', 'Try again tomorrow.');
      if (prior.exists) conflict('This payment already has a split request.');
      if (!payment.exists || payment.get('amount') !== input.total || payment.get('billPaymentKey')) {
        conflict('Choose an unchanged expense that is not linked to a bill.');
      }
      const date = requestData(expenseWrite.shape.date, payment.get('date'));
      tx.set(quota, { count: count + 1 });
      tx.create(lock, { recordId: ref.id });
      tx.create(ref, {
        recipientUid,
        sender: uid,
        from: email,
        recipient,
        date,
        label: input.label,
        total: input.total,
        share: input.share,
        source: source.id,
        version: payment.updateTime!,
        state: 'pending',
        createdAt: new Date().toISOString(),
      });
      return { id: ref.id };
    });
  }
  const { id, action } = requestData(answer, body);
  const ref = splits.doc(id);
  return db.runTransaction(async (tx) => {
    const row = (await tx.get(ref)).data();
    const senderAction = action === 'cancel' || action === 'settle';
    if (
      !row ||
      (senderAction
        ? row.sender !== uid
        : row.recipientUid !== uid || row.recipient !== email || row.sender === uid)
    ) {
      throw new ApiError(404, 'unavailable', 'Split not available.');
    }
    const next = { accept: 'accepted', decline: 'declined', cancel: 'cancelled', settle: 'settled' }[action];
    if (row.state === next) return { id };
    if (row.state !== (action === 'settle' ? 'accepted' : 'pending'))
      conflict('This request has already changed.');
    const source = ownerCollection(db, row.sender, 'expenses').doc(row.source);
    if (action === 'cancel' || action === 'decline') {
      tx.delete(createJournal(db, row.sender).doc(digest('split:' + source.path)));
    }
    if (action === 'accept') {
      const payment = await tx.get(source);
      if (!payment.updateTime?.isEqual(row.version))
        conflict('The original payment changed. Ask the payer to review it.');
      const amount = (Math.round(row.total * 100) - Math.round(row.share * 100)) / 100;
      tx.update(source, { amount });
      tx.create(ownerCollection(db, uid, 'expenses').doc(), {
        amount: row.share,
        category: 'Other',
        description: row.label,
        date: row.date,
        createdAt: new Date().toISOString(),
      });
    }
    tx.update(ref, { state: next, ...(action === 'accept' ? { acceptedBy: uid } : {}) });
    return { id };
  });
}
