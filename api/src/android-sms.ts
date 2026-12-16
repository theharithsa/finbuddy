import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { profileId } from '../shared/profiles';
import { expenseWrite } from './contracts';
import { dataNamespace } from './deployment';
import { ApiError } from './errors';
import type { FinancialScope } from './financial-scope';
import { accessTo, permit } from './profile-access';
import { saveImportedExpense } from './records';
import { digest } from './tokens';

const destination = z.strictObject({ profileId: profileId.nullable(), installationId: z.uuid() });
export const smsDeviceInput = destination.extend({ action: z.enum(['status', 'assign', 'release']) });
export const smsDeviceState = z.object({
  state: z.enum(['available', 'on_this_device', 'on_another_device', 'released']),
});
export const smsExpenseInput = destination.extend({ fingerprint: z.string().regex(/^[0-9a-f]{64}$/), expense: expenseWrite });
export const smsExpenseResult = z.object({ id: z.string() });

type Assignment = { device: string; uid: string; membershipKey: string | null };

function profileAssignment(db: Firestore, uid: string, profile: string | null) {
  return db.collection(dataNamespace + '/androidSmsProfiles').doc(profile ? `profile:${profile}` : `personal:${uid}`);
}

function installation(db: Firestore, uid: string, id: string) {
  return db.collection(dataNamespace + '/androidSmsInstallations').doc(digest(uid + '\0' + id));
}

async function expensesAccess(db: Firestore, tx: Transaction, uid: string, profile: string) {
  const access = await accessTo(db, profile, uid, tx);
  permit(access.view, ['expenses'], true);
  return access;
}

async function assignmentStillValid(db: Firestore, tx: Transaction, profile: string | null, holder: Assignment) {
  if (!profile) return true;
  try {
    const access = await expensesAccess(db, tx, holder.uid, profile);
    return access.key === holder.membershipKey;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'profile_access') return false;
    throw error;
  }
}

export async function smsDevice(db: Firestore, uid: string, input: z.infer<typeof smsDeviceInput>): Promise<z.infer<typeof smsDeviceState>> {
  const { profileId: profile, installationId, action } = input;
  const destination = profileAssignment(db, uid, profile);
  const device = installation(db, uid, installationId);
  return db.runTransaction(async (tx) => {
    const access = action !== 'release' && profile ? await expensesAccess(db, tx, uid, profile) : undefined;
    const holder = (await tx.get(destination)).data() as Assignment | undefined;
    if (action === 'release') {
      // A former editor can release their own assignment after losing profile access.
      if (holder?.device === device.id) {
        const saved = await tx.get(device);
        tx.delete(destination);
        if (saved.get('profileId') === profile) tx.delete(device);
      }
      return { state: 'released' };
    }
    if (holder && holder.device !== device.id && await assignmentStillValid(db, tx, profile, holder)) {
      if (action === 'status') return { state: 'on_another_device' };
      throw new ApiError(409, 'sms_device_conflict', 'SMS import is already on for this profile on another phone. Turn it off there to use this phone.');
    }
    if (action === 'status') {
      return { state: holder?.device === device.id && holder.membershipKey === (access?.key ?? null)
        ? 'on_this_device' : 'available' };
    }

    const previous: unknown = (await tx.get(device)).get('profileId');
    if (previous !== profile && (previous === null || typeof previous === 'string')) {
      const old = profileAssignment(db, uid, previous);
      if ((await tx.get(old)).get('device') === device.id) tx.delete(old);
    }
    tx.set(destination, { device: device.id, uid, membershipKey: access?.key ?? null });
    tx.set(device, { profileId: profile });
    return { state: 'on_this_device' };
  });
}

export async function importSmsExpense(db: Firestore, session: DecodedIdToken, input: z.infer<typeof smsExpenseInput>) {
  const { profileId: profile, installationId, expense, fingerprint } = input;
  const uid = session.uid;
  const device = installation(db, uid, installationId);
  return db.runTransaction(async (tx) => {
    const access = profile ? await expensesAccess(db, tx, uid, profile) : undefined;
    const holder = (await tx.get(profileAssignment(db, uid, profile))).data() as Assignment | undefined;
    if (holder?.device !== device.id || holder.membershipKey !== (access?.key ?? null)) {
      throw new ApiError(409, 'sms_device_required', 'Turn on SMS import for this profile on this phone before syncing.');
    }
    const actorName = typeof session.name === 'string' && session.name.trim() ? session.name.trim().slice(0, 100) : 'FinBuddy member';
    const scope: FinancialScope = access ? { ...access, actor: uid, actorName, required: ['expenses'] } : uid;
    const id = 'android-sms-' + fingerprint;
    await saveImportedExpense(db, tx, scope, id, expense);
    return { id };
  });
}
