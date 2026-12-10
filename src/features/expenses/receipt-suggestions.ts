import { expensePlatforms } from '../../../api/shared/expense-apps';

export interface ReceiptFields {
  amount: string;
  date: string;
  category: string;
  platform: string;
  description: string;
}
export interface ExpenseExample { category: string; description: string; app?: string }

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const common = new Set('the and for from with india receipt invoice total date bill paid payment store limited private pvt ltd cash other general description'.split(' '));
const rails = new Set(['Cash', 'Google Pay', 'PhonePe', 'Paytm', 'CRED', 'MobiKwik']);
const training: Record<string, string[]> = {
  'Food & Dining': ['restaurant cafe bistro bakery coffee chai dosa idli thali meal dining takeaway pizza biryani', 'restaurant kitchen lunch breakfast dinner food delivery sandwich tea'],
  Transportation: ['auto rickshaw cab taxi meter fare metro bus petrol diesel fuel toll parking', 'ride trip taxi transport petrol station bus fare'],
  Shopping: ['groceries supermarket kirana provisions grocery vegetables rice milk atta dal', 'retail apparel clothing electronics shoes shopping supermarket grocery'],
  Entertainment: ['cinema theatre movie ticket multiplex concert music streaming subscription', 'movie cinema popcorn entertainment theatre'],
  'Bills & Utilities': ['electricity broadband water utility recharge telecom internet gas cylinder', 'electricity power consumption units broadband fibre landline'],
  Healthcare: ['pharmacy chemist medicines medical clinic hospital consultation tablets diagnostics', 'pharmacy prescription medicine tablets laboratory clinic'],
  Education: ['school tuition course college university education textbook fees', 'tuition coaching classes school semester'],
  Travel: ['hotel stay room checkin checkout flight airline boarding accommodation', 'hotel lodging airline airfare travel booking'],
};

function words(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
function phrase(value: string): string { return words(value).join(' '); }
function hasPhrase(text: string, name: string): boolean {
  const key = phrase(name);
  return Boolean(key) && (' ' + text + ' ').includes(' ' + key + ' ');
}

function receiptTotal(lines: string[]): string | undefined {
  const candidates = new Map<number, Set<string>>();
  for (const [index, line] of lines.entries()) {
    if (/\b(?:sub[\s-]*total|savings|change|tendered|balance carried|tax total|total tax|total (?:items?|qty|quantity|discount|savings|gst|taxable))\b/i.test(line)) continue;
    const label = /\b(grand\s+total|(?:net|total|final)\s+(?:amount\s+)?(?:payable|paid)|amount\s+(?:paid|payable)|net\s+payable|bill\s+(?:total|amount)|total\s+due|net\s+amount|invoice\s+total|total(?:\s+amount)?)\b/i.exec(line);
    if (!label) continue;
    const tail = line.slice(label.index + label[0].length).trim();
    const amount = tail.replace(/^(?:[:=\s]|\((?:inr|rs\.?|₹)\))+/i, '') || (lines[index + 1] ?? '');
    // Only a standalone INR amount may follow the label, never a quantity, tax breakdown or reference number.
    const match = /^(?:(?:₹|rs\.?|inr)\s*)?(\d{1,9}|\d{1,3}(?:(?:,\d{2})*,\d{3}|(?:,\d{3})+))(?:\.(\d{1,2}))?(?:\s*(?:\/-|inr|rs\.?|₹))?$/i.exec(amount.trim());
    if (!match) continue;
    const value = Number(match[1].replaceAll(',', '') + '.' + (match[2] || '0'));
    if (value <= 0 || !Number.isSafeInteger(Math.round(value * 100))) continue;
    const rank = /paid|payable|grand|final/i.test(label[0]) ? 2 : 1;
    const group = candidates.get(rank) ?? new Set<string>();
    group.add(value.toFixed(2));
    candidates.set(rank, group);
  }
  const best = candidates.get(2) ?? candidates.get(1);
  return best?.size === 1 ? [...best][0] : undefined;
}

function receiptDate(lines: string[]): string | undefined {
  const found = new Set<string>();
  for (const line of lines) {
    if (/\b(?:due|delivery|expir\w*|valid|birth|best before|period|statement from)\b/i.test(line)) continue;
    const iso = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/.exec(line);
    const indian = /\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})\b/.exec(line);
    const named = /\b(\d{1,2})[\s./-]+([a-z]{3,9})[\s,./-]+(20\d{2})\b/i.exec(line);
    if (!iso && !indian && !named) continue;
    const y = Number(iso?.[1] ?? indian?.[3] ?? named?.[3]);
    const year = y < 100 ? 2000 + y : y;
    const month = iso ? Number(iso[2]) : indian ? Number(indian[2]) : months.indexOf(named![2].slice(0, 3).toLowerCase()) + 1;
    const day = Number(iso?.[3] ?? indian?.[1] ?? named?.[1]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month && d.getUTCDate() === day) found.add(d.toISOString().slice(0, 10));
  }
  return found.size === 1 ? [...found][0] : undefined;
}

function merchantHeader(lines: string[]): string | undefined {
  return lines.slice(0, 5).map((s) => s.replace(/^(?:merchant(?: name)?|sold by|paid to|restaurant name)\s*:\s*/i, '').trim())
    .find((s) => s.length >= 3 && s.length <= 64 && /[\p{L}]{2}/u.test(s) &&
      !/[@:/=₹]|\d{3,}|\b(?:invoice|receipt|order|gstin|address|phone|customer|payment|date|amount|bill|tax|total|welcome|street|road|upi|thank)\b/i.test(s));
}

function classify(text: string, categories: Set<string>, history: ExpenseExample[]): string | undefined {
  const counts = new Map<string, Map<string, number>>();
  const vocabulary = new Set<string>();
  const add = (category: string, sample: string) => {
    if (!categories.has(category)) return;
    const bag = counts.get(category) ?? new Map<string, number>();
    for (const word of words(sample)) {
      if (word.length < 3 || common.has(word) || /\d/.test(word)) continue;
      bag.set(word, (bag.get(word) ?? 0) + 1);
      vocabulary.add(word);
    }
    if (bag.size) counts.set(category, bag);
  };
  for (const [category, samples] of Object.entries(training)) samples.forEach((sample) => add(category, sample));
  for (const item of history.slice(0, 250)) add(item.category, item.description);
  const tokens = [...new Set(words(text))].filter((word) => vocabulary.has(word));
  if (!tokens.length) return;
  // Multinomial Naive Bayes with additive smoothing and equal class priors.
  const ranked = [...counts].map(([category, bag]) => {
    const size = [...bag.values()].reduce((sum, n) => sum + n, 0);
    const score = tokens.reduce((sum, word) => sum + Math.log(((bag.get(word) ?? 0) + 0.25) / (size + vocabulary.size * 0.25)), 0);
    return { category, score, seen: tokens.some((word) => bag.has(word)) };
  }).sort((a, b) => b.score - a.score);
  if (ranked[0]?.seen && ranked[0].score - (ranked[1]?.score ?? -Infinity) > Math.log(3)) return ranked[0].category;
}

export function suggestReceipt(text: string, categoryNames: string[], appNames: string[], history: ExpenseExample[] = []): Partial<ReceiptFields> {
  const lines = text.slice(0, 35000).split(/\r?\n/).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const description = merchantHeader(lines);
  const header = phrase(lines.slice(0, 5).filter((s) => !/\b(?:offer|download|coupon|powered by|pay using|accept)\b/i.test(s)).join(' '));
  const platforms = expensePlatforms(appNames).filter((p) => p.name !== 'Other').sort((a, b) => b.name.length - a.name.length);
  const aliases: Record<string, string[]> = { 'Grofers/Blinkit': ['Grofers', 'Blinkit'], 'Google Pay': ['GPay', 'Google Pay'] };
  const matches = (name: string, normalized: string) => (aliases[name] ?? [name]).some((alias) => hasPhrase(normalized, alias));
  const payLines = phrase(lines.filter((s) => /\b(?:paid|payment method|mode of payment|paid via|tender)\b/i.test(s)).join(' '));
  const merchant = platforms.find((p) => !rails.has(p.name) && matches(p.name, header));
  const payment = platforms.find((p) => rails.has(p.name) && (matches(p.name, payLines) || (p.name !== 'Cash' && matches(p.name, header))));
  const categories = new Set(categoryNames);
  const previous = history.filter((e) => categories.has(e.category) && (
    (description && phrase(e.description) === phrase(description)) || (merchant && e.app && phrase(e.app) === phrase(merchant.name))
  ));
  const priorLabels = new Set(previous.map((e) => e.category));
  const category = priorLabels.size === 1 ? previous[0].category :
    (merchant && categories.has(merchant.category) ? merchant.category : classify(lines.slice(0, 70).join(' '), categories, history));
  const foreign = /(?:[$€£]|\b(?:usd|eur|gbp|aed)\b)/i.test(lines.join(' '));
  return { amount: foreign ? undefined : receiptTotal(lines), date: receiptDate(lines), description, platform: (merchant ?? payment)?.name, category };
}
