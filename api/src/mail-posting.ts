import type { Firestore, DocumentReference, Transaction } from 'firebase-admin/firestore';
import type { analyse } from './mail-analysis';
import { normalize } from './mail-analysis';
import { digest } from './tokens';
import { dataNamespace } from './deployment';
import { createJournal, ownerCollection } from './records';
import { householdPaths } from '../shared/household';

type Proposal = NonNullable<ReturnType<typeof analyse>>;
export type Grant = { ref: DocumentReference; version: string };
export async function checkGrant(tx: Transaction, grant?: Grant) {
  if (grant && (await tx.get(grant.ref)).get('version') !== grant.version) throw new Error('Disconnected');
}
export async function postMail(db: Firestore, uid: string, key: string, item: Proposal, grant?: Grant) {
  const journal = createJournal(db, uid);
  const receipt = journal.doc(digest('gmail:' + key));
  const ledger = ownerCollection(db, uid, 'expenses');
  return db.runTransaction(async (tx) => {
    await checkGrant(tx, grant);
    if ((await tx.get(receipt)).exists) return 'previous';
    const createdAt = new Date().toISOString();
    if (item.kind === 'credit') {
      const utr = journal.doc(digest('upi:' + item.reference));
      if ((await tx.get(utr)).exists) return 'previous';
      const splits = await tx.get(
        db
          .collection(dataNamespace + '/expenseSplits')
          .where('sender', '==', uid)
          .where('friendUpi', '==', item.vpa),
      );
      const matches = splits.docs.filter(
        (d) =>
          d.get('share') === item.amount &&
          d.get('date') <= item.paidOn &&
          ['accepted', 'pending'].includes(d.get('state')),
      );
      if (matches.length !== 1) return 'review';
      const split = matches[0];
      const source = await tx.get(ledger.doc(split.get('source')));
      if (!source.updateTime?.isEqual(split.get('version'))) return 'review';
      const income = ownerCollection(db, uid, householdPaths.income);
      const amountPaise = Math.round(item.amount * 100);
      const same = await tx.get(
        income.where('amountPaise', '==', amountPaise).where('date', '==', item.paidOn).limit(1),
      );
      if (!same.empty) return 'review';
      const credit = income.doc('repayment-' + split.id);
      tx.create(credit, {
        amountPaise,
        date: item.paidOn,
        name: ('Repayment · ' + split.get('label')).slice(0, 80),
      });
      tx.create(journal.doc(digest('credit:' + credit.path)), { recordId: split.id });
      tx.update(split.ref, { state: 'settled', incomeId: credit.id, paidOn: item.paidOn });
      tx.create(utr, { recordId: credit.id });
      tx.create(receipt, { recordId: credit.id, createdAt });
      return 'credited';
    }
    const expense = item.expense;
    const entries = await tx.get(
      ledger.where('amount', '==', expense.amount).where('date', '==', expense.date).limit(10),
    );
    if (!entries.empty) {
      const same = entries.docs.filter(
        (d) =>
          normalize(d.get('description') ?? '') === normalize(expense.description) ||
          (expense.app && normalize(d.get('app') ?? '') === normalize(expense.app)),
      );
      if (entries.size !== 1 || same.length !== 1) return 'review';
      tx.create(receipt, { recordId: same[0].id, createdAt });
      return 'linked';
    }
    const record = ledger.doc('gmail-' + key);
    tx.create(record, { ...expense, createdAt });
    tx.create(receipt, { recordId: record.id, createdAt });
    tx.create(journal.doc(digest('watch:' + key)), {
      mailWatch: createdAt,
      recordId: record.id,
      receipt: receipt.id,
    });
    return 'created';
  });
}

// Only coalesce an untouched automatic record with one exact, later SMS.
export async function reconcileSms(db: Firestore, uid: string, grant?: Grant) {
  const journal = createJournal(db, uid);
  const ledger = ownerCollection(db, uid, 'expenses');
  const recent = await journal
    .where('mailWatch', '>=', new Date(Date.now() - 31 * 86400000).toISOString())
    .orderBy('mailWatch', 'desc')
    .limit(30)
    .get();
  for (const watch of recent.docs) {
    await db.runTransaction(async (tx) => {
      await checkGrant(tx, grant);
      const record = ledger.doc(watch.get('recordId'));
      const saved = await tx.get(record);
      if (!saved.exists || !saved.createTime?.isEqual(saved.updateTime!)) return;
      const same = await tx.get(
        ledger.where('amount', '==', saved.get('amount')).where('date', '==', saved.get('date')).limit(3),
      );
      const sms = same.docs.filter(
        (d) =>
          d.id.startsWith('android-sms-') &&
          normalize(d.get('description') ?? '') === normalize(saved.get('description')),
      );
      if (same.size !== 2 || sms.length !== 1) return;
      if ((await tx.get(journal.doc(digest('split:' + record.path)))).exists) return;
      const receipt = journal.doc(watch.get('receipt'));
      if ((await tx.get(receipt)).get('recordId') !== record.id) return;
      tx.update(receipt, { recordId: sms[0].id });
      tx.delete(record);
      tx.delete(watch.ref);
    });
  }
}
