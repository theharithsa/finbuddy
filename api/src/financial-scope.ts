import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { Profile, ProfileTool } from '../shared/profiles';
import { accessTo, permit, profileDoc, unavailable } from './profile-access';
import { dataNamespace } from './deployment';

export interface SharedScope {
  view: Profile;
  actor: string;
  actorName: string;
  key: string;
  required: ProfileTool[];
}
export type FinancialScope = string | SharedScope;
export function financeRoot(db: Firestore, scope: FinancialScope) {
  return typeof scope === 'string'
    ? db.collection(dataNamespace + '/users').doc(scope)
    : profileDoc(db, scope.view.id);
}
export async function recheckWrite(db: Firestore, scope: FinancialScope, tx: Transaction) {
  if (typeof scope === 'string') return;
  const current = await accessTo(db, scope.view.id, scope.actor, tx);
  if (current.key !== scope.key) throw unavailable();
  permit(current.view, scope.required, true);
}
