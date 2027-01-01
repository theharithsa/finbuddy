import { GoogleAuthProvider, reauthenticateWithPopup, type User } from 'firebase/auth';
import { validateReceiptFile } from './receipt-file';

interface Part {
  mimeType?: string;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: Part[];
  headers?: { name: string; value: string }[];
}
interface Message {
  id: string;
  payload: Part;
}
const flatten = (part: Part): Part[] => [part, ...(part.parts ?? []).flatMap(flatten)];
const bytes = (data: string) =>
  Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function gmailBills(user: User, signal: AbortSignal) {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
  provider.setCustomParameters({ login_hint: user.email ?? '', prompt: 'select_account' });
  const auth = await reauthenticateWithPopup(user, provider);
  const token = GoogleAuthProvider.credentialFromResult(auth)?.accessToken;
  if (!token) throw new Error('No Gmail grant');
  async function read<T>(suffix: string): Promise<T> {
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages' + suffix, {
      headers: { Authorization: 'Bearer ' + token },
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Gmail unavailable');
    return response.json() as Promise<T>;
  }
  const q = encodeURIComponent(
    'newer_than:60d {subject:receipt subject:invoice subject:bill subject:payment subject:order subject:UPI}',
  );
  async function page(cursor: string): Promise<GmailPage> {
    const list = await read<{ messages?: { id: string }[]; nextPageToken?: string }>(
      '?maxResults=10&q=' + q + (cursor ? '&pageToken=' + encodeURIComponent(cursor) : ''),
    );
    const items = await metadata(list.messages ?? []);
    const next = list.nextPageToken;
    return { items, more: next ? () => page(next) : undefined };
  }
  async function metadata(ids: { id: string }[]) {
    return Promise.all(
      ids.map(async ({ id }) => {
        const path = '/' + encodeURIComponent(id);
        const meta = await read<Message>(
          path + '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date',
        );
        const header = (name: string) =>
          meta.payload.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
        const sent = Date.parse(header('date'));
        const title = meta.payload.headers?.find((h) => h.name.toLowerCase() === 'subject')?.value ?? 'Bill';
        return {
          id,
          title,
          sender: header('from') || 'Unknown sender',
          date: Number.isFinite(sent)
            ? new Date(sent).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'Asia/Kolkata',
              })
            : '',
          async scan() {
            const message = await read<Message>(path + '?format=full');
            const parts = flatten(message.payload);
            const file = parts.find(
              (part) =>
                /^(application\/pdf|image\/(jpeg|png|webp))$/.test(part.mimeType ?? '') &&
                (part.mimeType === 'application/pdf' ||
                  part.headers?.some(
                    (h) => h.name.toLowerCase() === 'content-disposition' && /^attachment/i.test(h.value),
                  )),
            );
            let text = '';
            let attachmentFailed = false;
            if (file?.body) {
              try {
                if ((file.body.size ?? 0) > 5242880) throw new Error('Attachment too large');
                const data =
                  file.body.data ??
                  (
                    await read<{ data: string }>(
                      path + '/attachments/' + encodeURIComponent(file.body.attachmentId ?? ''),
                    )
                  ).data;
                const receipt = new File([bytes(data)], 'bill', { type: file.mimeType });
                validateReceiptFile(receipt);
                const { readReceipt } = await import('./receipt-reader');
                text = await readReceipt(receipt, signal);
              } catch {
                signal.throwIfAborted();
                attachmentFailed = true;
              }
            }
            let bodyText = '';
            const body =
              parts.find((p) => p.mimeType === 'text/plain' && p.body?.data) ??
              parts.find((p) => p.mimeType === 'text/html' && p.body?.data);
            if (body?.body?.data) {
              bodyText = new TextDecoder().decode(bytes(body.body.data)).slice(0, 60000);
              // Never render the email or resolve its external images and links.
              if (body.mimeType === 'text/html')
                bodyText = bodyText
                  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
                  .replace(/<\/?(?:br|tr|div|p)\b[^>]*>/gi, '\n')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/&nbsp;/gi, ' ')
                  .replace(/&#(?:8377|x20b9);/gi, '₹')
                  .replace(/&amp;/gi, '&');
            }
            if (attachmentFailed && !bodyText.trim()) throw new Error('No readable receipt');
            const digest = await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(user.uid + '|' + id),
            );
            return {
              key: Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join(''),
              text: text || bodyText || title,
              body: bodyText.trim(),
              attachmentFailed,
              attachment: !!text,
            };
          },
        };
      }),
    );
  }
  return page('');
}
type GmailPage = { items: GmailBill[]; more?: () => Promise<GmailPage> };
export interface GmailBill {
  id: string;
  title: string;
  sender: string;
  date: string;
  scan: () => Promise<{
    key: string;
    text: string;
    body: string;
    attachmentFailed?: boolean;
    attachment: boolean;
  }>;
}
