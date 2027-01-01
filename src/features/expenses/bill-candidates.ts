import type { Expense } from '@/lib/types';

export function billCandidates(expenses: Expense[], amount: string, date: string, merchant: string) {
  const normalized = (input: string) =>
    input
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
      .trim();
  const sameDay = (expense: Expense) => Boolean(date && expense.date.slice(0, 10) === date);
  const sms = (expense: Expense) => expense.id.startsWith('android-sms-');
  const priority = (expense: Expense) => Number(sameDay(expense)) * 2 + Number(sms(expense));
  const matches = expenses.filter((e) => e.amount === Number(amount)).sort((a, b) => priority(b) - priority(a));
  const exact = matches.filter(
    (e) =>
      sameDay(e) &&
      sms(e) &&
      normalized(merchant).length >= 3 &&
      normalized(e.description) === normalized(merchant),
  );
  return { matches, suggested: exact.length === 1 ? exact[0].id : '' };
}
