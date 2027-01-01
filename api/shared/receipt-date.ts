const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthName = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const namedDay = '(\\d{1,2})(?:st|nd|rd|th)?';
const separator = '[\\s,./-]+';
const named = new RegExp('\\b' + namedDay + separator + monthName + separator + '(20\\d{2}|\\d{2})(?![\\d:])\\b|\\b' +
  monthName + separator + namedDay + separator + '(20\\d{2}|\\d{2})(?![\\d:])\\b', 'gi');
const numeric = /\b(?:(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2}))(?=\b|T\d{2}:)/g;
const labels = /\b(?:payment\s+due|(?:due|delivery|expiry|expiration|birth|print(?:ed)?|dispatch|statement|valid(?:ity)?|best\s+before)(?:\s+(?:on|date|by|until|from|to))?|date\s+of\s+birth|(?:paid|payment|txn|transaction|purchased?|billed|invoiced?|ordered|order|receipt|bill)(?:\s+(?:placed|issued))?(?:\s+(?:on|at|date|time))?|date(?:\s+of\s+(?:payment|transaction|purchase|order|invoice))?)\b/gi;

export type DateSource = 'Paid' | 'Order' | 'Invoice' | 'Date';
export interface DateChoice { date: string; source: DateSource }
export type ReceiptDate = { kind: 'found'; choice: DateChoice } | { kind: 'ambiguous'; choices: DateChoice[] } | { kind: 'missing' };
const priority: DateSource[] = ['Paid', 'Order', 'Invoice', 'Date'];

function source(label: string): DateSource | undefined {
  if (/\b(?:due|delivery|expir|birth|print|dispatch|statement|valid|best)/i.test(label)) return;
  if (/\b(paid|payment|txn|transaction)\b/i.test(label)) return 'Paid';
  if (/\b(?:purchase|order)/i.test(label)) return 'Order';
  if (/\b(?:receipt|invoice|bill)/i.test(label)) return 'Invoice';
  return 'Date';
}

function validDate(year: number, month: number, day: number): string | undefined {
  const fullYear = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (date.getUTCFullYear() === fullYear && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return date.toISOString().slice(0, 10);
  return undefined;
}

function datesIn(line: string) {
  const values: { index: number; date: string }[] = [];
  for (const m of line.matchAll(numeric)) {
    const date = validDate(Number(m[1] ?? m[6]), Number(m[2] ?? m[5]), Number(m[3] ?? m[4]));
    if (date) values.push({ index: m.index, date });
  }
  for (const m of line.matchAll(named)) {
    const day = Number(m[1] ?? m[5]);
    const month = months.indexOf((m[2] ?? m[4]).slice(0, 3).toLowerCase()) + 1;
    const date = validDate(Number(m[3] ?? m[6]), month, day);
    if (date) values.push({ index: m.index, date });
  }
  return values.sort((a, b) => a.index - b.index);
}

export function receiptDate(lines: string[]): ReceiptDate {
  const choices = new Map<string, DateChoice>();
  let previous: string[] = [];
  for (const line of lines) {
    const fields = [...line.matchAll(labels)];
    const dates = datesIn(line);
    for (const [i, candidate] of dates.entries()) {
      const preceding = fields.filter(match => match.index < candidate.index);
      const label = preceding[preceding.length - 1]?.[0] ?? (previous.length === dates.length ? previous[i] : previous.length === 1 ? previous[0] : '');
      // An offer, identifier or a service period can contain a calendar date.
      const prefix = line.slice(0, candidate.index).split('\t').pop() ?? '';
      if (/\b(?:coupon|offer|order\s*(?:id|no\.?|number|#)|invoice\s*(?:id|no\.?|number|#)|billing\s+period|statement\s+(?:from|to))\b/i.test(prefix) && preceding.length < 2) continue;
      const origin = source(label);
      if (!origin) continue;
      const existing = choices.get(candidate.date);
      if (!existing || priority.indexOf(origin) < priority.indexOf(existing.source)) choices.set(candidate.date, { date: candidate.date, source: origin });
    }
    const leftover = line.replace(labels, '').replace(/[\s:|./&-]+/g, '');
    previous = !dates.length && !leftover ? fields.map(m => m[0]) : [];
  }
  for (const origin of priority) {
    const best = [...choices.values()].filter(choice => choice.source === origin);
    if (best.length === 1) return { kind: 'found', choice: best[0] };
    if (best.length > 1) return { kind: 'ambiguous', choices: best.slice(0, 3) };
  }
  return { kind: 'missing' };
}
