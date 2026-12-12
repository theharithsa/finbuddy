import { z } from 'zod';
import { monthRange, periodExpenses, totalAmount } from '@/lib/finance-period';
import { formatCurrency, type Expense } from '@/lib/types';

import { currentOccurrences, billSchema, holdingSchema, incomeSchema, maxPaise, paymentSchema } from '../../api/shared/household';
export { billDateInMonth, billPaymentKey, billSchema, holdingKinds, holdingSchema, incomeSchema, paymentSchema } from '../../api/shared/household';

export type IncomeDraft = z.infer<typeof incomeSchema>;
export type BillDraft = z.infer<typeof billSchema>;
export type HoldingDraft = z.infer<typeof holdingSchema>;
export type Income = IncomeDraft & { id: string };
export type Bill = BillDraft & { id: string };
export type Holding = HoldingDraft & { id: string };
export type BillPayment = z.infer<typeof paymentSchema> & { id: string };

export interface Household {
  income: Income[];
  bills: Bill[];
  holdings: Holding[];
  payments: BillPayment[];
}

export function money(paise: number): string {
  return formatCurrency(paise / 100);
}

export function parsePaise(value: FormDataEntryValue | null, allowZero = false): number | undefined {
  const normalized = typeof value === 'string' ? value.trim().replace(',', '.') : '';
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return undefined;
  const [rupees, decimal = ''] = normalized.split('.');
  const paise = Number(rupees) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise > maxPaise || paise < (allowZero ? 0 : 1)) return undefined;
  return paise;
}

export interface BillOccurrence {
  bill: Bill;
  dueDate: string;
  expense?: Expense;
}

export function monthlyCheckIn(month: string, today: string, expenses: Expense[], household: Pick<Household, 'income' | 'bills' | 'payments'>) {
  const range = monthRange(month);
  const throughDate = month === today.slice(0, 7) ? today : range.to;
  const income = household.income.filter(({ date }) => date >= range.from && date <= throughDate)
    .sort((a, b) => b.date.localeCompare(a.date));
  const spentPaise = Math.round(totalAmount(periodExpenses(expenses, range.from, throughDate)) * 100);
  const bills = listBillOccurrences(household.bills, household.payments, expenses, month, throughDate);
  const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date(range.from + 'T12:00:00'));
  return { range, throughDate, income, spentPaise, bills, monthLabel };
}

export function listBillOccurrences(
  bills: Bill[],
  payments: BillPayment[],
  expenses: Expense[],
  month: string,
  asOf = monthRange(month).to,
): BillOccurrence[] {
  return currentOccurrences(bills, payments, expenses, month, asOf);
}
