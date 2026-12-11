import { createHash, randomUUID } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { z } from 'zod';
import { ApiError } from './errors';
import { environment, storageBucket } from './deployment';

const maxBytes = 5 * 1024 * 1024;
export const receiptInput = z.strictObject({
  name: z.string().trim().min(1).max(240),
  type: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  bytes: z
    .string()
    .min(4)
    .max(Math.ceil(maxBytes / 3) * 4)
    .regex(/^[a-zA-Z0-9+/]+={0,2}$/),
});
export interface PreparedReceipt {
  id: string;
  name: string;
  fingerprint: string;
}
export function sharedReceiptPath(profile: string, id: unknown) {
  const valid = z.uuid().safeParse(id);
  return valid.success ? environment + '/profileReceipts/' + profile + '/' + valid.data : undefined;
}
export async function prepareReceipt(
  profile: string,
  input: z.infer<typeof receiptInput>,
): Promise<PreparedReceipt> {
  const bytes = Buffer.from(input.bytes, 'base64');
  const signature = bytes.subarray(0, 12);
  const types = {
    'application/pdf': signature.subarray(0, 5).toString() === '%PDF-',
    'image/jpeg': signature.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/png': signature.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/webp':
      signature.toString('ascii', 0, 4) === 'RIFF' && signature.toString('ascii', 8, 12) === 'WEBP',
  };
  if (!bytes.length || bytes.length > maxBytes || !types[input.type])
    throw new ApiError(422, 'invalid_receipt', 'Choose a JPEG, PNG, WebP or PDF up to 5 MB.');
  const id = randomUUID();
  await getStorage()
    .bucket(storageBucket)
    .file(sharedReceiptPath(profile, id)!)
    .save(bytes, {
      resumable: false,
      contentType: input.type,
      metadata: { cacheControl: 'private, no-store' },
    });
  return { id, name: input.name, fingerprint: createHash('sha256').update(bytes).digest('hex') };
}
export async function discardReceipt(profile: string, id: unknown) {
  const path = sharedReceiptPath(profile, id);
  if (path) await getStorage().bucket(storageBucket).file(path).delete({ ignoreNotFound: true });
}
