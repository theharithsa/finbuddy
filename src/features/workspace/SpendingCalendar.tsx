import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Flame } from '@/components/brand/Icons';
import { localDate, monthRange, shiftMonth, totalAmount } from '@/lib/finance-period';
import { formatCurrency, formatDate, type Expense } from '@/lib/types';
import './spending-calendar.css';

const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

function shortAmount(value: number) {
  if (value < 1000 || (Number.isInteger(value) && value < 10000)) return '₹' + Number(value.toFixed(2));
  if (value >= 1e9) return '₹99Cr+';
  const [scale, suffix] = value >= 1e7 ? [1e7, 'Cr'] : value >= 1e5 ? [1e5, 'L'] : [1000, 'k'];
  return '₹' + Number((value / scale).toFixed(1)) + suffix;
}

export function calendarDays(month: string, expenses: Expense[], today: string) {
  const byDate = new Map<string, Expense[]>();
  for (const entry of expenses) {
    const key = entry.date.slice(0, 10);
    if (key.slice(0, 7) !== month) continue;
    const rows = byDate.get(key) ?? [];
    rows.push(entry);
    byDate.set(key, rows);
  }
  const length = Number(monthRange(month).to.slice(-2));
  let run = 0,
    longest = 0,
    end = 0;
  const days = Array.from({ length }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0');
    const rows = byDate.get(date) ?? [];
    const amount = totalAmount(rows);
    run = date <= today && !rows.length ? run + 1 : 0;
    if (run > longest) {
      longest = run;
      end = i + 1;
    }
    return { date, rows, amount, future: date > today && !rows.length };
  });
  return { days, longest, end };
}

interface CalendarProps {
  expenses: Expense[];
  initialMonth: string;
  renderExpense: (expense: Expense) => ReactNode;
}

export function SpendingCalendar({ expenses, initialMonth, renderExpense }: CalendarProps) {
  const today = localDate();
  const details = useRef<HTMLDivElement>(null);
  const now = today.slice(0, 7);
  const [period, setPeriod] = useState(initialMonth > now ? now : initialMonth);
  const [picked, setPicked] = useState('');
  const [year, month] = period.split('-').map(Number);
  const first = new Date(year, month - 1, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const { days, longest, end } = calendarDays(period, expenses, today);
  const selected =
    days.find((d) => d.date === picked && !d.future) ??
    days.slice().reverse().find((d) => d.rows.length && d.date <= today) ??
    days.find((d) => d.date === today) ??
    days[0];
  const title = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const total = totalAmount(days.flatMap((d) => d.rows));
  const move = (delta: number) => {
    setPeriod(shiftMonth(period, delta));
    setPicked('');
  };
  return (
    <section className="spend-calendar" aria-label="Spending calendar">
      <div className="spend-layout">
        <div className="spend-month">
          <div className="spend-nav">
            <div aria-live="polite">
              <h2 key={period}>{title}</h2>
              <strong>{formatCurrency(total)}</strong>
            </div>
            <div role="group" aria-label="Calendar navigation">
              <button type="button" aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPeriod(now);
                  setPicked(today);
                }}
              >
                Today
              </button>
              <button type="button" aria-label="Next month" disabled={period >= now} onClick={() => move(1)}>
                <ChevronRight size={20} />
              </button>
            </div>
          </div>
          <div className="spend-grid">
            {labels.map((label) => (
              <span key={label} aria-hidden="true">
                {label}
              </span>
            ))}
            {days.map(({ date, amount, future }, index) => {
              const tone = amount >= 5000 ? 4 : amount >= 1000 ? 3 : amount >= 500 ? 2 : amount > 0 ? 1 : 0;
              const exact = '₹' + whole.format(amount);
              const short = shortAmount(amount);
              return (
                <button
                  key={date}
                  type="button"
                  style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  data-level={tone}
                  disabled={future}
                  aria-current={date === today ? 'date' : undefined}
                  aria-label={formatDate(date) + (future ? ', future date' : ', ' + formatCurrency(amount))}
                  aria-pressed={selected.date === date}
                  onClick={(event) => {
                    setPicked(date);
                    if (event.detail > 0 && window.matchMedia('(max-width:950px)').matches) {
                      requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'nearest' }));
                    }
                  }}
                >
                  <span>{index + 1}</span>
                  <b>
                    {!future && (
                      <>
                        <span className="day-wide">{exact.length > 8 ? short : exact}</span>
                        <span className="day-narrow" data-long={short.length > 5}>
                          {short}
                        </span>
                      </>
                    )}
                  </b>
                </button>
              );
            })}
          </div>
          <div className="spend-key">
            Less
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} data-level={n} aria-hidden="true" />
            ))}
            More
          </div>
        </div>
        <div className="spend-aside">
          <div className="spend-details">
            <div ref={details} aria-live="polite">
              <h3 key={selected.date}>{formatDate(selected.date)}</h3>
              <strong>{formatCurrency(selected.amount)}</strong>
              <p>
                {selected.rows.length
                  ? selected.rows.length + (selected.rows.length === 1 ? ' expense' : ' expenses')
                  : 'No expenses recorded on this day.'}
              </p>
            </div>
            {selected.rows.length > 0 && <ul>{selected.rows.map(renderExpense)}</ul>}
          </div>
          {total > 0 && (
            <section className="spend-streak">
              <h3>
                <Flame size={19} />
                Longest no-spend streak
              </h3>
              <strong>
                {longest} {longest === 1 ? 'day' : 'days'}
              </strong>
              <p>
                {longest
                  ? 'No expenses recorded ' +
                    (longest === 1
                      ? 'on ' + formatDate(days[end - 1].date)
                      : 'from ' + (end - longest + 1) + ' to ' + end + ' ' + title) +
                    '.'
                  : 'An expense was recorded each day.'}
              </p>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
