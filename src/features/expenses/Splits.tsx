import { allocate, type SplitMode } from '../../../api/shared/split-allocation';
import './inbox.css';
const emptyFriend = () => ({ email: '', value: '', upi: '' });
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { formatCurrency as money, type Expense } from '@/lib/types';
import { indiaDate } from '../../../api/shared/planning';
import { profileRequest, ProfileError } from '../profiles/client';

type Split = {
  source?: string;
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
  const [friends, setFriends] = useState([emptyFriend()]);
  const [mode, setMode] = useState<SplitMode>('equal');
  function update(index: number, patch: Partial<ReturnType<typeof emptyFriend>>) {
    setFriends((items) => items.map((x, i) => (i === index ? { ...x, ...patch } : x)));
  }
  const [notice, note] = useState('');
  const [busy, working] = useState(false);
  const [focus, show] = useState('');
  const [filter, search] = useState('');
  const payment = expenses.find((x) => x.id === selected);
  const parts = payment
    ? allocate(
        payment.amount,
        mode,
        friends.map((x) => Number(x.value)),
      )
    : null;
  const addresses = friends.map((x) => x.email.trim().toLowerCase());
  const duplicate = addresses.some(
    (address, i) => address && (address === user.email?.toLowerCase() || addresses.indexOf(address) !== i),
  );
  const used = new Set(
    rows.filter((r) => r.source && (open(r) || r.state === 'settled')).map((r) => r.source),
  );
  const today = indiaDate();
  const available = expenses.filter(
    (e) =>
      !used.has(e.id) &&
      !e.billPaymentKey &&
      e.date <= today &&
      e.amount >= 0.02 &&
      !e.id.startsWith('share-'),
  );
  const outstanding = (direction: Split['direction']) =>
    rows
      .filter((x) => x.direction === direction && open(x))
      .reduce((n, x) => n + Math.round(x.share * 100), 0) / 100;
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
      if (!abort.signal.aborted)
        note(e instanceof ProfileError ? e.message : 'Could not open shared expenses.');
    });
    return () => abort.abort();
  }, [user]);
  async function send(path: string, payload: unknown) {
    if (busy) return;
    working(true);
    note('');
    try {
      await profileRequest(user, '/inbox/' + path, { method: 'POST', payload });
      if (path === 'splits') {
        pick('');
        setFriends([emptyFriend()]);
        setMode('equal');
      }
      show('');
      note(
        path === 'splits'
          ? 'Saved. Each friend has a separate private payment link below.'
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
    <section className="expense-inbox friends-page" data-dt-mask="true">
      <header>
        <h1>Friends &amp; Splits</h1>
        <p>One bill, everyone’s share. Track what comes back to you.</p>
      </header>
      <div className="split-totals">
        <span>
          To receive<strong>{money(outstanding('sent'))}</strong>
        </span>
        <span>
          To pay<strong>{money(outstanding('received'))}</strong>
        </span>
      </div>
      <div className="friends-layout">
        <div className="split-builder">
          <h2>Split a payment</h2>
          {!available.length && (
            <p>
              Save a new expense first. Bills, received shares and payments already split stay out of this
              list.
            </p>
          )}
          <form
            key={selected}
            onSubmit={(e) => {
              e.preventDefault();
              if (!payment || !parts || duplicate || !available.includes(payment)) return;
              const data = new FormData(e.currentTarget);
              void send('splits', {
                expenseId: payment.id,
                total: payment.amount,
                label: data.get('label'),
                payTo: data.get('payTo') || undefined,
                mode,
                friends: friends.map((x, i) => ({
                  email: addresses[i],
                  friendUpi: x.upi.trim() || undefined,
                  value: mode === 'equal' ? undefined : Number(x.value),
                })),
              });
            }}
          >
            <label>
              Split a saved expense
              <select
                required
                value={selected}
                disabled={!available.length || busy}
                onChange={(e) => {
                  pick(e.target.value);
                  setMode('equal');
                  setFriends([emptyFriend()]);
                  note('');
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
                  Shared note
                  <input name="label" placeholder="Dinner with friends" required maxLength={80} />
                </label>
                <div role="group" aria-label="How to split" className="share-modes">
                  {(['equal', 'percent', 'amount'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => {
                        if (mode !== m) {
                          setMode(m);
                          setFriends(friends.map((x) => ({ ...x, value: '' })));
                        }
                      }}
                    >
                      {m === 'equal' ? 'Equal' : m === 'percent' ? 'Percent %' : 'Amount ₹'}
                    </button>
                  ))}
                </div>
                <datalist id="split-friends">
                  {Array.from(new Set(rows.map((r) => r.other))).map((email) => (
                    <option key={email} value={email} />
                  ))}
                </datalist>
                {friends.map((friend, i) => (
                  <fieldset className="friend-row" key={i}>
                    <div className="share-line">
                      <strong>Friend {i + 1}</strong>
                      <span>{parts ? money(parts[i + 1] / 100) : '—'}</span>
                      {friends.length > 1 && (
                        <button
                          aria-label={'Remove friend ' + (i + 1)}
                          type="button"
                          onClick={() => setFriends(friends.filter((_, n) => n !== i))}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className={'share-inputs ' + mode}>
                      <label>
                        Friend’s email
                        <input
                          required
                          type="email"
                          list="split-friends"
                          placeholder="friend@example.com"
                          value={friend.email}
                          onChange={(e) => update(i, { email: e.target.value })}
                        />
                      </label>
                      {mode !== 'equal' && (
                        <label>
                          {mode === 'percent' ? 'Share (%)' : 'Share (₹)'}
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            step="0.01"
                            max={mode === 'percent' ? 99.99 : payment.amount}
                            required
                            value={friend.value}
                            onChange={(e) => update(i, { value: e.target.value })}
                          />
                        </label>
                      )}
                    </div>
                  </fieldset>
                ))}
                {friends.length < 20 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFriends([...friends, emptyFriend()])}
                  >
                    + Add friend
                  </Button>
                )}
                <div className="my-share" aria-live="polite">
                  {parts ? (
                    <>
                      <div className="share-line">
                        <strong>
                          Your share
                          {mode === 'percent'
                            ? ' · ' +
                              (10000 - friends.reduce((a, x) => a + Math.round(Number(x.value) * 100), 0)) /
                                100 +
                              '%'
                            : ''}
                        </strong>
                        <strong>{money(parts[0] / 100)}</strong>
                      </div>
                      <div className="share-track" aria-hidden="true">
                        {parts.map((v, i) => (
                          <i key={i} style={{ flex: v, opacity: i === 0 ? 1 : 0.35 + (i % 3) * 0.17 }} />
                        ))}
                      </div>
                      <p>
                        {money(payment.amount)} paid ·{' '}
                        {money((Math.round(payment.amount * 100) - parts[0]) / 100)} to collect
                      </p>
                    </>
                  ) : (
                    <p>
                      {mode === 'percent'
                        ? 'Enter each percentage. Keep the total below 100% so the rest is yours.'
                        : 'Leave at least ₹0.01 for each person, including you.'}
                    </p>
                  )}
                  {duplicate && (
                    <p role="alert">Use a different email for each friend and leave out your own.</p>
                  )}
                </div>
                <details>
                  <summary>UPI payment details (optional)</summary>
                  <label>
                    Your UPI ID for guest links
                    <input name="payTo" placeholder="you@bank" />
                  </label>
                  {friends.map((x, i) => (
                    <label key={i}>
                      Friend {i + 1} UPI ID for matching repayments
                      <input value={x.upi} onChange={(e) => update(i, { upi: e.target.value })} />
                    </label>
                  ))}
                </details>
                <p>
                  Each friend sees your email, note, date, total and their own share. Repayments count as
                  income.
                </p>
                <Button disabled={!parts || busy || duplicate}>Save split</Button>
              </>
            )}
          </form>
        </div>
        <div className="split-history">
          <h2>Shared payments</h2>
          <p role="status">{busy ? 'Saving…' : notice}</p>
          {!rows.length && !notice && (
            <p>
              Your first split will appear here. You can share a private link or record a repayment, even if
              your friend hasn’t joined.
            </p>
          )}
          {rows.length > 1 && (
            <label>
              Find a friend
              <input type="search" value={filter} onChange={(e) => search(e.target.value)} />
            </label>
          )}
          {list.map((row) => {
            const own = row.direction === 'sent';
            const link = location.origin + '/app#pay/' + row.guestCode;
            const credits = income.filter(
              (i) => i.date >= row.date && i.amountPaise === Math.round(row.share * 100),
            );
            const candidates = credits.filter((i) => !rows.some((r) => r.incomeId === i.id));
            const hasLinked =
              credits.length > candidates.length ||
              rows.some(
                (r) =>
                  r.direction === 'sent' &&
                  r.state === 'settled' &&
                  r.share === row.share &&
                  r.paidOn &&
                  r.paidOn >= row.date,
              );
            const chooseCredit = hasLinked || candidates.length > 0;
            const collected = rows
              .filter(
                (r) =>
                  r.direction === 'sent' &&
                  r.state === 'settled' &&
                  (row.source ? r.source === row.source : r.id === row.id),
              )
              .reduce((n, r) => n + Math.round(r.share * 100), 0);
            return (
              <article key={row.id}>
                <strong>
                  {row.label} · {money(row.share)}
                </strong>
                <p>
                  {row.other} · {row.date}
                </p>
                <p>
                  Bill {money(row.total)} · {own ? 'Their share' : 'Your share'} {money(row.share)}
                </p>
                <p>
                  {row.state === 'settled'
                    ? (row.offline ? 'Settled offline on ' : 'Settled on ') +
                      row.paidOn +
                      (own
                        ? ' · Income ' +
                          money(row.share) +
                          ' · Net spend ' +
                          money((Math.round(row.total * 100) - collected) / 100)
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
                                  distinct: chooseCredit,
                                  offline: value === 'offline',
                                }),
                          });
                        }}
                      >
                        <label>
                          Income received
                          <select name="incomeId" required defaultValue={chooseCredit ? '' : 'new'}>
                            <option value="">Choose how you were paid</option>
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
                          <input
                            type="date"
                            name="date"
                            min={row.date}
                            max={today}
                            defaultValue={today}
                            required
                          />
                        </label>
                        <p>
                          {hasLinked &&
                            'A payment of this amount is already linked. Only add income for a separate payment. '}
                          Confirm only after receiving the money. Link existing income if you already recorded
                          it.
                        </p>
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
        </div>
      </div>
    </section>
  );
}
