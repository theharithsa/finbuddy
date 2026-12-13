import { z } from 'zod';
import {
  directoryView,
  grantInput,
  inviteInput,
  inviteView,
  profileId,
  profileInput,
  profileView,
  teamView,
  type ProfileTool,
} from '../shared/profiles';
import { documentId, expenseWrite } from './contracts';
import type { Operation } from './openapi';
import { receiptInput } from './profile-receipts';

export const newProfile = profileInput.extend({ id: profileId.optional() });
export const updateProfile = profileInput.partial().extend({ archived: z.boolean().optional() })
  .refine((fields) => Object.keys(fields).length > 0, 'Supply at least one profile field.');
const pid = { name: 'profileId', in: 'path' as const, required: true, schema: profileId };
const rid = { name: 'id', in: 'path' as const, required: true, schema: documentId };
const management: Operation[] = [
  {
    id: 'profiles-list',
    method: 'GET',
    path: '/profiles',
    summary: 'List your active profiles, invitations and archives',
    response: directoryView,
  },
  {
    id: 'profiles-create',
    method: 'POST',
    path: '/profiles',
    summary: 'Create a household or business profile',
    request: newProfile,
    response: profileView,
    status: 201,
  },
  {
    id: 'profiles-update',
    method: 'PATCH',
    path: '/profiles/{profileId}',
    summary: 'Rename, recolour, archive or restore a profile',
    parameters: [pid],
    request: updateProfile,
    response: profileView,
  },
  {
    id: 'profiles-team',
    method: 'GET',
    path: '/profiles/{profileId}/members',
    summary: 'List profile members and pending invitations as owner',
    parameters: [pid],
    response: teamView,
  },
  {
    id: 'profiles-member-edit',
    method: 'PATCH',
    path: '/profiles/{profileId}/members/{id}',
    summary: 'Change a member’s role and tools',
    parameters: [pid, rid],
    request: grantInput,
    status: 204,
  },
  {
    id: 'profiles-member-remove',
    method: 'DELETE',
    path: '/profiles/{profileId}/members/{id}',
    summary: 'Remove a member or leave a profile',
    parameters: [pid, rid],
    status: 204,
  },
  {
    id: 'profiles-invite',
    method: 'POST',
    path: '/profiles/{profileId}/invitations',
    summary: 'Invite a verified email address to selected tools',
    parameters: [pid],
    request: inviteInput,
    response: inviteView,
    status: 201,
  },
  {
    id: 'profiles-cancel',
    method: 'DELETE',
    path: '/profiles/{profileId}/invitations/{id}',
    summary: 'Cancel an outstanding invitation',
    parameters: [pid, rid],
    status: 204,
  },
  {
    id: 'profiles-accept',
    method: 'POST',
    path: '/profiles/invitations/{id}/accept',
    summary: 'Accept an invitation using its verified recipient account',
    parameters: [rid],
    response: profileView,
  },
].map((op) => ({ ...op, access: 'session', tag: 'Profiles' }) as Operation);
const grants: Record<string, ProfileTool[]> = {
  expenses: ['expenses'],
  categories: ['expenses'],
  people: ['expenses'],
  'bill-templates': ['expenses'],
  catalog: ['expenses'],
  'expense-apps': ['expenses'],
  budgets: ['budgets'],
  'budget-templates': ['budgets'],
  income: ['income'],
  holdings: ['savings'],
  bills: ['bills'],
  'bill-payments': ['bills', 'expenses'],
  finvision: ['finvision'],
  summary: ['expenses', 'income', 'savings', 'budgets'],
};
export function resourceTools(operation: Operation) {
  return operation.id === 'record-payment'
    ? (['bills', 'expenses'] as ProfileTool[])
    : grants[operation.path.split('/')[1]];
}
export function profileOperations(personal: Operation[]) {
  const financial = personal.filter(
    (op) =>
      resourceTools(op) && !['planning-preview', 'planning-adopt', 'planning-projection'].includes(op.id),
  );
  return [
    ...management,
    {
      id: 'shared-profile-detail', method: 'GET', path: '/profiles/{profileId}', tag: 'Profiles',
      summary: 'Read this profile, your current role and your available tools',
      access: 'read', parameters: [pid], response: profileView,
    } satisfies Operation,
    ...financial.map((op): Operation => {
      const edit = op.path === '/expenses/{id}' && op.method === 'PATCH';
      const add = op.path === '/expenses' && op.method === 'POST';
      return {
        ...op,
        id: 'shared-' + op.id,
        tag: 'Profile finances',
        path: '/profiles/{profileId}' + op.path,
        summary: op.summary.replace(/an owned/g, 'a profile').replace(/owned|owner-scoped/g, 'profile'),
        tools: resourceTools(op),
        parameters: [pid, ...(op.parameters ?? [])],
        ...(add || edit
          ? {
              request: (edit ? expenseWrite.partial() : expenseWrite).extend({
                receipt: receiptInput.nullable().optional(),
              }),
            }
          : {}),
      };
    }),
  ];
}
