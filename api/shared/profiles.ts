import { z } from 'zod';

export const profileTools = ['expenses', 'income', 'bills', 'budgets', 'savings', 'finvision'] as const;
export type ProfileTool = (typeof profileTools)[number];
export const toolLabels: Record<ProfileTool, string> = {
  expenses: 'Expenses',
  income: 'Income',
  bills: 'Bills & EMIs',
  budgets: 'Budgets',
  savings: 'Savings & investments',
  finvision: 'FinVision',
};
export const profileColors = [
  'lavender',
  'ocean',
  'forest',
  'marigold',
  'rose',
  'indigo',
  'clay',
  'jade',
  'slate',
  'monochrome',
] as const;
export const profileId = z.uuid();
export const profileInput = z.strictObject({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(['Household', 'Business']),
  color: z.enum(profileColors),
});
export const grantInput = z.strictObject({
  role: z.enum(['viewer', 'editor']),
  tools: z
    .array(z.enum(profileTools))
    .min(1)
    .max(profileTools.length)
    .refine((values) => new Set(values).size === values.length, 'Select each tool once.'),
});
export const inviteInput = grantInput.extend({
  email: z
    .email()
    .max(254)
    .transform((email) => email.trim().toLowerCase()),
});
export const profileView = profileInput.extend({
  id: profileId,
  role: z.enum(['owner', 'editor', 'viewer']),
  tools: z.array(z.enum(profileTools)),
  archived: z.boolean(),
});
export const inviteView = grantInput.extend({
  id: profileId,
  profileId,
  profileName: z.string(),
  expiresAt: z.number(),
});
export const membershipView = grantInput.extend({ uid: z.string(), name: z.string() });
export const directoryView = z.object({
  profiles: z.array(profileView),
  archived: z.array(profileView),
  invitations: z.array(inviteView),
});
export const teamView = z.object({
  members: z.array(membershipView),
  pending: z.array(inviteView.extend({ email: z.string() })),
});
export type Profile = z.infer<typeof profileView>;
export type Grant = z.infer<typeof grantInput>;
export type Directory = z.infer<typeof directoryView>;
export const profileLimit = 5;
