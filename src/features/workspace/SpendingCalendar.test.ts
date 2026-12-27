import { describe, expect, it } from 'vitest';
import { calendarDays } from './SpendingCalendar';

const expense = (date: string, amount: number, id: string) => ({
  id,
  date,
  amount,
  description: 'Lunch',
  category: 'Food',
  createdAt: '2024-03-01',
});

describe('Spending calendar', () => {
  it('sums paise by expense date across the entire ledger, including leap day', () => {
    const entries = Array.from({ length: 40 }, (_, index) => expense('2024-02-29', 0.1, String(index)));
    const { days } = calendarDays(
      '2024-02',
      [...entries, expense('2024-02-29', 0.2, 'a'), expense('2024-03-01', 500, 'b')],
      '2024-03-01',
    );
    expect(days).toHaveLength(29);
    expect(days[28].amount).toBe(4.2);
    expect(days[28].rows).toHaveLength(41);
  });
  it('excludes future blanks from streaks and counts linked expenses only once', () => {
    const entries = [{ ...expense('2026-12-03', 100, 'b'), billPaymentKey: 'paid' }];
    const { days, longest, end } = calendarDays('2026-12', entries, '2026-12-06');
    expect(days[2].amount).toBe(100);
    expect(days[6].future).toBe(true);
    expect([longest, end]).toEqual([3, 6]);
  });
});
