import { monthlyCash } from '../../../api/shared/planning';
import { ArrowDownLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Landmark, Plus, Wallet } from '@/components/brand/Icons';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/brand/BrandMark';
import { formatDate } from '@/lib/types';
import { billPaymentKey, money, type BillOccurrence, type Holding, type Income } from '@/lib/household';
import type { Editor } from './HouseholdEditor';
import { MoneyRecordRow } from './MoneyRecordRow';

interface MoneyHomeProps {
  monthLabel: string;
  currentMonth: boolean;
  today: string;
  income: Income[];
  spentPaise: number;
  repaymentsPaise?: number;
  bills: BillOccurrence[];
  holdings: Holding[];
  onMonthChange: (direction: -1 | 1) => void;
  onEdit?: (editor: Editor) => void;
  profile?: { name: string; kind: string; role: string };
  showIncome?: boolean;
  onExpenses?: () => void;
  onBills?: () => void;
  onSavings?: () => void;
  onPlanner?: () => void;
}

function dueLabel(dueDate: string, today: string) {
  if (dueDate === today) return 'Due today';
  return (dueDate < today ? 'Overdue · ' : 'Due ') + formatDate(dueDate);
}

export function MoneyHome({ monthLabel, currentMonth, today, income, spentPaise, repaymentsPaise = 0, bills, holdings, onMonthChange, onEdit, profile, showIncome = true, onExpenses, onBills, onSavings, onPlanner }: MoneyHomeProps) {
  const { earned, billsPaise, left } = monthlyCash(income, spentPaise, bills);
  const fullSummary = showIncome && Boolean(onExpenses && onBills);
  const due = bills.filter(({ expense }) => !expense);

  const estimateCopy = !income.length
    ? 'Add income you’ve received to see what’s left.'
    : left < 0
      ? 'Logged expenses and unpaid bills are ahead of recorded income.'
      : 'An estimate based on what you’ve logged.';
  const savingsPaise = holdings.reduce((total, entry) => total + entry.amountPaise, 0);

  return (
    <>
      <header className="m3-page-heading money-home-heading">
        <div>
          <span className="m3-page-kicker"><span className="money-kicker-dot" /> {profile ? `${profile.kind} · ${profile.role === 'owner' ? 'Owner' : profile.role === 'editor' ? 'Can edit' : 'Can view'}` : 'Monthly check-in'}</span>
          <h1>{profile?.name ?? 'Your money, in view.'}</h1>
          <p>{profile && !fullSummary ? 'Your monthly check-in for the tools shared with you.' : 'See what came in, what went out, and what’s still on the calendar.'}</p>
        </div>
        <div className="money-period" role="group" aria-label="Summary month">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => onMonthChange(-1)}><ChevronLeft size={19} /></Button>
          <span aria-live="polite">{monthLabel}</span>
          <Button variant="ghost" size="icon" aria-label="Next month" disabled={currentMonth} onClick={() => onMonthChange(1)}><ChevronRight size={19} /></Button>
        </div>
      </header>

      {(showIncome || onExpenses || onBills) && <section className="money-hero" aria-label="Monthly money summary">
        <div className="money-hero-balance">
          <span className="money-hero-label"><Wallet size={19} /> {fullSummary ? 'Left after bills' : onExpenses ? 'Expenses logged' : showIncome ? 'Income received' : 'Scheduled bills'}</span>
          <strong className="money-hero-amount">{fullSummary ? (income.length ? money(left) : '—') : onExpenses ? money(spentPaise) : showIncome ? money(earned) : String(bills.length)}</strong>
          <p>{fullSummary ? estimateCopy : monthLabel}</p>
          {showIncome && onEdit && <Button className="money-hero-action" onClick={() => onEdit({ kind: 'income', defaultDate: currentMonth ? undefined : today })}><Plus size={18} /> Add income</Button>}
        </div>
        <div className="money-metrics">
          <span className="money-metrics-title">How it adds up</span>
          {showIncome && <div><span>Income received</span><strong>{money(earned)}</strong></div>}
          {repaymentsPaise > 0 && <div><span>Spent after repayments</span><strong>{money(spentPaise - repaymentsPaise)}</strong></div>}
          {onExpenses && <button type="button" aria-label={profile ? 'View expenses' : undefined} onClick={onExpenses}><span>Expenses logged</span><strong>{money(spentPaise)}</strong><ChevronRight size={16} /></button>}
          {onBills && <button type="button" onClick={onBills}><span>{onExpenses ? 'Bills still due' : 'Scheduled bills'}</span><strong>{onExpenses ? money(billsPaise) : bills.length}</strong><ChevronRight size={16} /></button>}
        </div>
      </section>}

      <div className="money-home-grid">
        {onBills && <section className="money-home-bills" aria-labelledby="home-bills-heading">
          <header className="money-panel-heading">
            <span className="m3-row-icon"><CalendarDays size={22} /></span>
            <div><h2 id="home-bills-heading">Bills &amp; EMIs</h2><p>{!onExpenses ? 'Bill schedules for this month.' : due.length ? 'A look at the payments still to make.' : 'Keep rent, fees, and recurring payments on your radar.'}</p></div>
          </header>
          {due.length > 0 ? (
            <ul className="money-compact-list">
              {due.slice(0, 3).map(({ bill, dueDate }) => <li key={billPaymentKey(bill.id, dueDate)}>
                <div><strong>{bill.name}</strong><small className={onExpenses && dueDate < today ? 'money-overdue' : undefined}>{onExpenses ? dueLabel(dueDate, today) : formatDate(dueDate)}</small></div>
                <strong>{money(bill.amountPaise)}</strong>
              </li>)}
            </ul>
          ) : <p className="money-quiet money-home-empty">{!onExpenses ? 'No bills scheduled for this month.' : bills.length ? 'You’re caught up on the bills shown for this month.' : 'No bills due on your list this month.'}</p>}
          <div className="money-panel-actions">
            <Button variant="secondary" onClick={onBills}>Manage bills <ArrowRight size={17} /></Button>
            {onEdit && <Button variant="ghost" onClick={() => onEdit({ kind: 'bills' })}>Add bill</Button>}
          </div>
        </section>}

        {onSavings && <section className="money-savings-note" aria-labelledby="home-savings-heading">
          <div className="money-savings-title">
            <span className="m3-page-kicker"><Landmark size={15} /> Set aside</span>
            <h2 id="home-savings-heading">Savings &amp; investments</h2>
          </div>
          <div className="money-savings-body">
            <div>
              {holdings.length ? <div className="money-held"><strong>{money(savingsPaise)}</strong><small>Latest values from {holdings.length} {holdings.length === 1 ? 'entry' : 'entries'}</small></div>
                : <p className="money-quiet">Start with a balance you know. It could be an emergency fund, an FD, or a mutual fund.</p>}
            </div>
            <BrandMark className="money-savings-mark" />
          </div>
          <div className="money-panel-actions">
            {holdings.length
              ? <Button variant="secondary" onClick={onSavings}>Open savings <ArrowRight size={17} /></Button>
              : onEdit && <Button variant="secondary" onClick={() => onEdit({ kind: 'holdings' })}><Plus size={17} /> Add savings or investment</Button>}
            {onPlanner && <Button variant="secondary" onClick={onPlanner}>FinVision dashboard <ArrowRight size={17} /></Button>}
          </div>
        </section>}
        {!onSavings && onPlanner && <Button variant="secondary" onClick={onPlanner}>FinVision dashboard <ArrowRight size={17} /></Button>}
      </div>

      {showIncome && income.length > 0 && <details className="money-list-panel money-income-list">
        <summary><ArrowDownLeft size={19} /> Income this month <small>{income.length} {income.length === 1 ? 'entry' : 'entries'}</small><ChevronRight className="money-disclosure-arrow" size={17} /></summary>
        <ul className="money-record-list">
          {income.map((entry) => <li key={entry.id}>
            <MoneyRecordRow title={entry.name} description={formatDate(entry.date)} amount={money(entry.amountPaise)}
              editLabel={`Edit income: ${entry.name}`} onEdit={onEdit ? () => onEdit({ kind: 'income', entry }) : undefined} />
          </li>)}
        </ul>
      </details>}
    </>
  );
}
