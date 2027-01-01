export type ReceiptTotal =
  | { kind: 'found'; amount: string }
  | { kind: 'ambiguous'; amounts: string[] }
  | { kind: 'missing' | 'foreign' };

export function receiptLines(text: string): string[] {
  return text.slice(0, 35000).normalize('NFKC').split(/\r?\n/).map((line) => line.trim().replace(/[^\S\t]+/gu, ' ')).filter(Boolean);
}

// A settlement can follow a grand total and a coupon on delivery-app bills.
const labels = [
  /^(?:(?:(?:total|final|net)\s+)?(?:amount|amt\.?)\s+(?:actually\s+)?(?:paid|charged|debited)|(?:total|you|actually)\s+paid|paid(?:\s+(?:amount|amt))?)(?=$|[\s:=(.₹|*\d])/i,
  /^(?:(?:grand|net|final|rounded|invoice|bill|order)\s*total(?:\s+(?:amount|amt))?|(?:total|net|final|bill|balance|amount|amt)\s+(?:(?:amount|amt)\s+)?(?:due|payable)|(?:bill|invoice|net|final|payable)\s+(?:amount|amt)|total\s+bill(?:\s+amount)?|(?:amount|total)\s+to\s+pay|to\s+pay)(?=$|[\s:=(.₹|*\d])/i,
  /^(?:total(?:\s+(?:amount|amt))?|payable)(?=$|[\s:=(.₹|*\d])/i,
];

const foreignCode = /\b(?:USD|EUR|GBP|AED|CAD|AUD|SGD|JPY|CNY|RMB)\b/i;
const rupees = /₹|\b(?:inr|rs\.?|rupees?)(?=\W|\d|$)/i;
const notFinal = /^(?:item\s+total|sub[\s.-]*total|total\s+(?:items?|qty|quantity|units?|discount|savings|tax(?:able)?|gst|cgst|sgst|vat|before)\b|paid\s+(?:via|to|with|using|by|on|at|from|through)\b)/i;
const adjustment = /^(?:coupon(?:\s+(?:applied|discount))?|promo(?:tional)?\s+(?:discount|credit)|discount(?:\s+applied)?|(?:wallet|gift\s*card|store|reward)\s+credit)\b/i;
const digits = /^(\d{1,9}|\d{1,3}(?:(?:,\d{2})*,\d{3}|(?:,\d{3})+))(?:\.(\d{1,2}))?$/;

function showsForeignPrice(line: string): boolean {
  // Crossed-out offers and FREE delivery prices do not describe the currency of the payment.
  if (/\b(?:free|coupon|offer)\b/i.test(line)) return false;
  if (/^(?:item|sub)\s*total\b/i.test(line) && (line.match(/\d[\d,.]*/g)?.length ?? 0) > 1) return false;
  return foreignCode.test(line) || /[$€£¥]\s*\d|\d\s*[$€£¥](?:\s|$)/.test(line);
}

function amountText(value: string): string {
  return value
    .replace(/\(\s*(?:incl(?:uding|usive)?\.?(?:\s+of)?(?:\s+all)?\s+(?:gst|tax(?:es)?)|after\s+(?:tax|discount)s?)\s*\)/gi, ' ')
    .replace(/\(\s*(₹|inr|rs\.?)\s*\)/gi, ' $1 ')
    .replace(/(?:₹|inr|rs\.?|rupees?)/gi, ' ')
    .replace(/^[\s:|=*·…]+|[\s|*]+$/g, '')
    .replace(/^\.{2,}\s*/, '')
    .replace(/\s*\/-\s*$/, '')
    .replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2')
    .trim();
}

function money(value: string): string | undefined {
  const match = digits.exec(amountText(value));
  if (!match) return;
  const whole = Number(match[1].replace(/,/g, ''));
  const paise = whole * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (paise > 0 && Number.isSafeInteger(paise)) return (paise / 100).toFixed(2);
  return undefined;
}

// The English OCR model sometimes reads a rupee glyph as ¥, # or F. Only repair image text
// when the bill identifies an Indian payment and three separately printed figures reconcile.
export function normalizeScannedPrices(text: string): string {
  if (!/[¥#%F]\s*\d/.test(text) || foreignCode.test(text)) return text;
  const indianPayment = /₹|\b(?:INR|rupees?|GSTIN|CGST|SGST|IGST|UPI)\b/i.test(text) ||
    (/\bGST\s*\(\s*govt\.?\s+taxes\s*\)/i.test(text) && /restaurant packaging|delivery partner fee/i.test(text));
  if (!indianPayment) return text;
  const lines = receiptLines(text);
  function printedPaise(label: RegExp): number | undefined {
    const rows = lines.filter((line) => label.test(line));
    if (rows.length !== 1) return;
    const price = /(?:^|[\s₹¥#%F-])(\d[\d,]*\.\d{2})\s*$/.exec(rows[0]);
    const amount = price && money(price[1]);
    return amount ? Number(amount.replace('.', '')) : undefined;
  }
  const grand = printedPaise(/^grand\s*total\b/i);
  const coupon = printedPaise(/^coupon\s+(?:applied|discount)\b/i);
  const paid = printedPaise(/^(?:amount\s+paid|paid)\b/i);
  if (grand === undefined || coupon === undefined || paid === undefined || grand - coupon !== paid) return text;

  return lines.map((line) => {
    if (/^(?:grand\s*total|(?:amount\s+)?paid|coupon\s+applied)\b/i.test(line)) {
      return line.replace(/(^|[\s+-])[¥#%F](?=\s*\d)/g, '$1₹');
    }
    return line.replace(/¥(?=\s*\d)/g, '₹');
  }).join('\n');
}

export function receiptTotal(lines: readonly string[]): ReceiptTotal {
  const hasForeign = lines.some(showsForeignPrice);
  const candidates = labels.map(() => new Set<string>());
  let sawPaid = false;
  let adjustmentAfterTotal = false;

  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/^[\s|*·•]+/, '').replace(/\bt[o0]ta[lI1]\b/gi, 'total');
    if (adjustment.test(line) && candidates.slice(1).some((group) => group.size)) adjustmentAfterTotal = true;
    if (notFinal.test(line)) continue;
    const rank = labels.findIndex((label) => label.test(line));
    if (rank < 0) continue;
    if (rank === 0) sawPaid = true;
    const label = line.match(labels[rank])![0];
    let tail = line.slice(label.length).replace(/^(\.)\s+(?=\S)/, ' ');
    if (!amountText(tail)) {
      // Some exports place the currency and price on the next printed line.
      const next = lines[index + 1] ?? '';
      tail += ' ' + next;
      if (rupees.test(next) && !amountText(tail)) tail += ' ' + (lines[index + 2] ?? '');
    }
    if (foreignCode.test(tail) || /[$€£¥]/.test(tail) || (hasForeign && !rupees.test(tail))) continue;
    const value = money(tail);
    if (!value) continue;
    candidates[rank].add(value);
    if (rank > 0) adjustmentAfterTotal = false;
  }

  const best = sawPaid ? candidates[0] : adjustmentAfterTotal ? undefined : candidates.find((group) => group.size);
  if (best?.size === 1) {
    const amount = [...best][0];
    const beforeCoupon = candidates[1].size ? candidates[1] : candidates[2];
    // A misread currency sign can add a leading digit. Ask for review if a discounted payment exceeds its total.
    if (sawPaid && adjustmentAfterTotal && beforeCoupon.size === 1 && Number(amount) > Number([...beforeCoupon][0])) {
      return { kind: 'missing' };
    }
    return { kind: 'found', amount };
  }
  if (best && best.size > 1) return { kind: 'ambiguous', amounts: [...best] };
  return { kind: hasForeign ? 'foreign' : 'missing' };
}
