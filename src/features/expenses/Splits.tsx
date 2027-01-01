import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { formatCurrency as money, type Expense } from '@/lib/types';
import { indiaDate } from '../../../api/shared/planning';
import { profileRequest, ProfileError } from '../profiles/client';

type Split = {
  id: string;
  other: string;
  direction: 'sent' | 'received';
  state: 'pending' | 'accepted' | 'settled' | 'cancelled' | 'declined';
  total: number;
  share: number;
  label: string;
  date: string;
  guestCode?: string;
  paidOn?: string;
  offline?: boolean;
  incomeId?: string;
};
interface Props {
  user: User;
  expenses: Expense[];
  income?: { id: string; amountPaise: number; date: string; name: string }[];
}
const open = (row: Split) => row.state === 'pending' || row.state === 'accepted';
export function Splits({ user, expenses, income = [] }: Props) {
  const [rows, setRows] = useState<Split[]>([]);
  const [selected, pick] = useState('');
  const [share, change] = useState('');
  const [notice, note] = useState('');
  const [busy, working] = useState(false);
  const [focus, show] = useState('');
  const [filter, search] = useState('');
  const payment = expenses.find((x) => x.id === selected);
  const today = indiaDate();
  const available = expenses.filter(
    (e) => !e.billPaymentKey && e.date <= today && e.amount >= 0.02 && !e.id.startsWith('share-'),
  );
  const outstanding = (direction: Split['direction']) =>
    rows.filter((x) => x.direction === direction && open(x)).reduce((n, x) => n + Math.round(x.share * 100), 0) /
    100;
  const list = rows
    .filter((x) => x.other.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => Number(open(b)) - Number(open(a)) || b.date.localeCompare(a.date));
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      const claimed = await profileRequest<{ count: number }>(user, '/inbox/claim', {
        method: 'POST',
        payload: {},
        signal: abort.signal,
      });
      if (claimed.count) note('New shares added. Remove any expense you don’t recognise.');
      setRows(await profileRequest<Split[]>(user, '/inbox/splits', { signal: abort.signal }));
    }
    void load().catch((e) => {
      if (!abort.signal.aborted) note(e instanceof ProfileError ? e.message : 'Could not open shared expenses.');
    });
    return () => abort.abort();
  }, [user]);
  async function send(path: string, payload: unknown) {
    if (busy) return;
    working(true);
    note('');
    try {
      await profileRequest(user, '/inbox/' + path, { method: 'POST', payload });
      pick('');
      change('');
      show('');
      note(
        path === 'splits'
          ? 'Share saved. Email the private payment link below, even if your friend hasn’t joined yet.'
          : 'Split updated.',
      );
      setRows(await profileRequest<Split[]>(user, '/inbox/splits'));
    } catch (e) {
      note(e instanceof ProfileError ? e.message : 'Reopen Friends & Splits to check the latest status.');
    } finally {
      working(false);
    }
  }
  return (
    <>
      <div className="split-totals">
        <span>
          To receive<strong>{money(outstanding('sent'))}</strong>
        </span>
        <span>
          To pay<strong>{money(outstanding('received'))}</strong>
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!payment) return;
          const values = new FormData(e.currentTarget);
          void send('splits', {
            expenseId: payment.id,
            total: payment.amount,
            share: Number(share),
            email: values.get('email'),
            label: values.get('label'),
            payTo: values.get('payTo') || undefined,
            friendUpi: values.get('friendUpi') || undefined,
          });
        }}
      >
        <label>
          Split a saved expense
          <select
            required
            value={selected}
            onChange={(e) => {
              const id = e.target.value;
              pick(id);
              change(
                (
                  Math.floor(Math.round((available.find((a) => a.id === id)?.amount ?? 0) * 100) / 2) / 100
                ).toFixed(2),
              );
            }}
          >
            <option value="">Choose a payment</option>
            {available.map((e) => (
              <option key={e.id} value={e.id}>
                {e.date} · {e.description} · {money(e.amount)}
              </option>
            ))}
          </select>
        </label>
        {payment && (
          <>
            <label>
              Friend’s email
              <input type="email" required name="email" list="split-friends" />
            </label>
            <datalist id="split-friends">
              {Array.from(new Set(rows.map((r) => r.other))).map((email) => (
                <option key={email} value={email} />
              ))}
            </datalist>
            <label>
              Shared note
              <input required name="label" maxLength={80} placeholder="Dinner" />
            </label>
            <label>
              Friend’s share (₹)
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                max={((Math.round(payment.amount * 100) - 1) / 100).toFixed(2)}
                value={share}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <label>
              Your UPI ID for the guest payment link (optional)
              <input name="payTo" placeholder="you@bank" />
            </label>
            <label>
              Friend’s UPI ID to match bank emails (optional)
              <input name="friendUpi" placeholder="friend@bank" />
            </label>
            <p>
              Your share is {money(Math.max(0, payment.amount - Number(share)))}. Keep {money(payment.amount)} in
              Expenses. The repayment will appear as income. Verify the address. Your friend will see your email,
              note, date and amounts when they sign in.
            </p>
            <Button disabled={busy}>Save split</Button>
          </>
        )}
      </form>
      <p role="status">{busy ? 'Saving…' : notice}</p>
      {rows.length > 1 && (
        <label>
          Find a friend
          <input type="search" value={filter} onChange={(e) => search(e.target.value)} />
        </label>
      )}
      {list.map((row) => {
        const own = row.direction === 'sent';
        const link = location.origin + '/app#pay/' + row.guestCode;
        const candidates = income.filter(
          (i) =>
            i.date >= row.date &&
            i.amountPaise === Math.round(row.share * 100) &&
            !rows.some((r) => r.incomeId === i.id),
        );
        const pay = own ? row.share : row.total - row.share;
        return (
          <article key={row.id}>
            <strong>
              {row.label} · {money(row.share)}
            </strong>
            <p>
              {row.other} · {row.date}
            </p>
            <p>
              Your share {money(row.total - pay)} · Their share {money(pay)}
            </p>
            <p>
              {row.state === 'settled'
                ? (row.offline ? 'Settled offline on ' : 'Settled on ') +
                  row.paidOn +
                  (own
                    ? ' · Income ' + money(row.share) + ' · Net spend ' + money(row.total - row.share)
                    : ' · Nothing to pay')
                : open(row)
                  ? own
                    ? 'Waiting for repayment'
                    : 'Your share is in Expenses. Pay your friend directly.'
                  : row.state}
            </p>
            {own && open(row) && (
              <>
                {row.guestCode && (
                  <>
                    <a
                      href={
                        'mailto:' +
                        encodeURIComponent(row.other) +
                        '?subject=FinBuddy%20payment&body=' +
                        encodeURIComponent(
                          'Your share is ' + money(row.share) + '. Pay without signing up: ' + link,
                        )
                      }
                    >
                      Email payment link
                    </a>
                    <Button
                      variant="outline"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(link)
                          .then(() => note('Payment link copied.'))
                          .catch(() => note('Use the email link to share.'))
                      }
                    >
                      Copy link
                    </Button>
                  </>
                )}
                {!row.guestCode && <p>The payment link expired. You can still record a repayment.</p>}
                <Button onClick={() => show(row.id === focus ? '' : row.id)}>Record repayment</Button>
                {focus === row.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      const value = String(data.get('incomeId'));
                      void send('decision', {
                        id: row.id,
                        action: 'settle',
                        ...(value.startsWith('credit:')
                          ? { incomeId: value.slice(7) }
                          : {
                              paidOn: data.get('date'),
                              distinct: candidates.length > 0,
                              offline: value === 'offline',
                            }),
                      });
                    }}
                  >
                    <label>
                      Income received
                      <select name="incomeId" required defaultValue={candidates.length ? '' : 'new'}>
                        <option value="">Select the matching credit</option>
                        {candidates.map((i) => (
                          <option key={i.id} value={'credit:' + i.id}>
                            {i.date} · {i.name} · {money(row.share)}
                          </option>
                        ))}
                        <option value="offline">Cash or offline payment · add income</option>
                        <option value="new">Bank transfer · add income</option>
                      </select>
                    </label>
                    <label>
                      Date for new income
                      <input type="date" name="date" min={row.date} max={today} defaultValue={today} required />
                    </label>
                    <p>Confirm only after receiving the money. Link existing income if you already recorded it.</p>
                    <Button disabled={busy}>Confirm {money(row.share)} received</Button>
                  </form>
                )}
              </>
            )}
            {((open(row) && (!own || row.state === 'pending')) || (!own && row.state === 'settled')) && (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => void send('decision', { id: row.id, action: own ? 'cancel' : 'decline' })}
              >
                {own ? 'Cancel split' : 'Remove from my expenses'}
              </Button>
            )}
          </article>
        );
      })}
    </>
  );
}
