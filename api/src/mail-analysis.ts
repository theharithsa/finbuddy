import { suggestReceipt, type ExpenseExample } from '../shared/receipt-suggestions';
import { expenseWrite, day } from './contracts';
import { indiaToday } from './records';

type Part = {
  mimeType?: string;
  body?: { data?: string };
  parts?: Part[];
  headers?: { name: string; value: string }[];
};
export interface Mail {
  id: string;
  payload: Part;
}
function body(p: Part): string {
  if (p.parts?.length) {
    const plain = p.parts.find((child) => child.mimeType === 'text/plain');
    return plain ? body(plain) : (p.parts.map(body).find((x) => x.trim()) ?? '');
  }
  if (!p.body?.data || !['text/html', 'text/plain'].includes(p.mimeType ?? '')) return '';
  const decoded = Buffer.from(p.body.data, 'base64url').toString('utf8').slice(0, 35000);
  return p.mimeType === 'text/plain'
    ? decoded
    : decoded
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/?(br|p|tr|div)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#(?:8377|x20b9);/gi, '₹');
}
const merchants = [
  'swiggy.com',
  'zomato.com',
  'blinkit.com',
  'amazon.in',
  'uber.com',
  'olacabs.com',
  'bigbasket.com',
  'zepto.com',
  'flipkart.com',
  'irctc.co.in',
  'myntra.com',
];
const banks = [
  'hdfcbank.net',
  'hdfcbank.com',
  'icicibank.com',
  'axisbank.com',
  'sbi.co.in',
  'kotak.com',
  'yesbank.in',
  'bankofbaroda.co.in',
];
export const normalize = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
export function analyse(mail: Mail, categories: string[], history: ExpenseExample[]) {
  const header = (key: string) => mail.payload.headers?.find((h) => h.name.toLowerCase() === key)?.value ?? '';
  const auth = header('authentication-results');
  const domain = auth.match(/\bdmarc=pass\b[^;]*?\bheader\.from=([a-z0-9.-]+)/i)?.[1].toLowerCase();
  if (!domain || !/^mx\.google\.com;/i.test(auth.trim())) return;
  const matches = (hosts: string[]) => hosts.some((host) => domain === host || domain.endsWith('.' + host));
  const text = body(mail.payload);
  const combined = header('subject') + '\n' + text;
  if (
    !/(?:₹|\bINR\b|\bRs\.?)/i.test(text) ||
    /\b(?:unpaid|failed|cancelled|refunded?|reversal|reversed|declined|pending|due date|payment due|pay now|cash on delivery|otp|scheduled|cashback)\b/i.test(
      combined,
    )
  )
    return;
  if (matches(banks) && /\bcredited\b/i.test(text)) {
    const amounts = [...text.matchAll(/(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/gi)];
    const vpas = [...text.matchAll(/\b(?:from|by)\s+(?:VPA\s*[:-]?\s*)?([\w.-]+@[\w.-]+)/gi)];
    const refs = [
      ...text.matchAll(/(?:UPI\s*)?(?:UTR|RRN|Ref(?:erence)?(?:\s*(?:No\.?|ID))?)\s*[:#-]?\s*(\d{12})\b/gi),
    ];
    const date = text.match(/\b(\d{4}-\d\d-\d\d)\b|\b(\d\d)[/-](\d\d)[/-](\d{4})\b/);
    const paidOn = date?.[1] ?? (date ? [date[4], date[3], date[2]].join('-') : '');
    if (
      amounts.length !== 1 ||
      refs.length !== 1 ||
      vpas.length !== 1 ||
      !day.safeParse(paidOn).success ||
      paidOn > indiaToday()
    )
      return;
    const amount = Number(amounts[0][1].replaceAll(',', ''));
    if (!expenseWrite.shape.amount.safeParse(amount).success) return;
    return { kind: 'credit' as const, amount, paidOn, reference: refs[0][1], vpa: vpas[0][1].toLowerCase() };
  }
  if (
    !matches(merchants) ||
    !/(?:^|\n)\s*(?:amount paid|paid|total paid|paid amount)\s*[:-]?\s*(?:₹|INR|Rs\.?)\s*\d/im.test(text)
  )
    return;
  const hint = suggestReceipt(text, categories, [], history);
  const description = hint.platform ?? hint.description;
  if (!hint.date || hint.date > indiaToday() || !description || !hint.amount) return;
  const checked = expenseWrite.safeParse({
    amount: Number(hint.amount),
    date: hint.date,
    description,
    category: hint.category ?? 'Other',
    ...(hint.platform ? { app: hint.platform } : {}),
  });
  if (checked.success) return { kind: 'expense' as const, expense: checked.data };
  return undefined;
}
