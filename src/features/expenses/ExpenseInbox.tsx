import { useEffect, useRef, useState, type FormEvent } from 'react';
import { billCandidates } from './bill-candidates';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency, type Expense } from '@/lib/types';
import { ProfileError, profileRequest } from '../profiles/client';
import { suggestReceipt } from './receipt-suggestions';
import type { GmailBill } from './gmail-bills';
import './inbox.css';

interface Props {
  user: User;
  expenses: Expense[];
  categories: string[];
}
type Split = {
  id: string;
  label: string;
  total: number;
  share: number;
  other: string;
  date: string;
  direction: 'sent' | 'received';
  state: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'settled';
};
const describe = (e: Expense) => e.date.slice(0, 10) + ' · ' + e.description + ' · ' + formatCurrency(e.amount);

export function ExpenseInbox(props: Props) {
  const [panel, setPanel] = useState<'gmail' | 'split'>();
  return (
    <div className="inbox-actions">
      <Button variant="outline" onClick={() => setPanel('gmail')}>
        Import from Gmail
      </Button>
      <Button variant="outline" onClick={() => setPanel('split')}>
        Split expenses
      </Button>
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(undefined);
        }}
      >
        {panel && (
          <DialogContent className="expense-inbox" data-dt-mask>
            <DialogHeader>
              <DialogTitle>{panel === 'gmail' ? 'Bills from Gmail' : 'Split expenses'}</DialogTitle>
              <DialogDescription>
                {panel === 'gmail'
                  ? 'Choose a bill, then check for an existing SMS payment.'
                  : 'Choose a saved payment or respond to an invitation.'}
              </DialogDescription>
            </DialogHeader>
            {panel === 'gmail' ? <Bills {...props} /> : <Splits {...props} />}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function Bills({ user, expenses, categories }: Props) {
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [messages, setMessages] = useState<GmailBill[]>();
  const [draft, setDraft] = useState<{
    key: string;
    amount: string;
    date: string;
    description: string;
    category: string;
  }>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    setNotice('');
    try {
      controller.current = new AbortController();
      const { gmailBills } = await import('./gmail-bills');
      controller.current.signal.throwIfAborted();
      setMessages(await gmailBills(user, controller.current.signal));
    } catch {
      setNotice(
        'Could not open Gmail. Check that you chose the Google account linked to FinBuddy and granted read access.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function choose(message: GmailBill) {
    setBusy(true);
    setNotice('');
    try {
      const { key, text } = await message.scan();
      const hint = suggestReceipt(text, categories, [], expenses);
      setDraft({
        key,
        amount: hint.amount ?? '',
        date: hint.date ?? '',
        description: hint.description ?? '',
        category: hint.category ?? '',
      });
      setMessages(undefined);
    } catch {
      setNotice('Could not read this bill. Try a different message with a PDF or image up to 5 MB.');
    } finally {
      setBusy(false);
    }
  }
  const { matches, suggested } = draft
    ? billCandidates(expenses, draft.amount, draft.date, draft.description)
    : { matches: [], suggested: '' };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    const { key, amount, ...fields } = draft;
    const selected = String(new FormData(event.currentTarget).get('match') ?? '');
    setBusy(true);
    try {
      const saved = await profileRequest<{ result: string }>(user, '/inbox/bills', {
        method: 'POST',
        payload: {
          key,
          expense: { ...fields, amount: Number(amount) },
          ...(selected === 'new' ? { distinct: true } : selected ? { link: selected } : {}),
        },
      });
      setDraft(undefined);
      setNotice(
        saved.result === 'linked'
          ? 'Bill linked. Your spending total is unchanged.'
          : saved.result === 'created'
            ? 'Expense added.'
            : 'This bill is already linked.',
      );
    } catch (e) {
      setNotice(e instanceof ProfileError ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!messages && !draft && (
        <>
          <p>
            Google asks for read access to your mailbox. FinBuddy checks up to ten matching subjects from the last
            30 days and reads only the bill you select. Review the suggested details before saving.
          </p>
          <p>
            Closing this window ends the session. Remove access in{' '}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
              Google connections
            </a>
            .
          </p>
          <Button disabled={busy} onClick={connect}>
            Connect Gmail
          </Button>
        </>
      )}
      {messages?.length === 0 && <p>No recent bill subjects found.</p>}
      {messages?.map((m) => (
        <button className="bill-subject" key={m.id} disabled={busy} onClick={() => choose(m)}>
          {m.title}
        </button>
      ))}
      {draft && (
        <form onSubmit={submit}>
          <label>
            Paid amount (₹)
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={draft.amount}
              onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
            />
          </label>
          <label>
            Payment date
            <input
              type="date"
              required
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            />
          </label>
          <label>
            Merchant or note
            <input
              value={draft.description}
              maxLength={120}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <label>
            Category
            <select
              required
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            >
              <option value="">Choose category</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {matches.length > 0 && (
            <label>
              Already logged by SMS or manually?
              <select key={draft.amount + draft.date + suggested} required name="match" defaultValue={suggested}>
                <option value="">Check payments with the same amount</option>
                {matches.map((e) => (
                  <option key={e.id} value={e.id}>
                    Link {e.id.startsWith('android-sms-') ? 'SMS' : ''} · {describe(e)}
                  </option>
                ))}
                <option value="new">Different purchase · create a new expense</option>
              </select>
            </label>
          )}
          <p>Linking keeps the existing expense. Only save bills you’ve paid.</p>
          <Button disabled={busy} type="submit">
            {matches.length ? 'Confirm selection' : 'Save paid expense'}
          </Button>
        </form>
      )}
      <p role="status">{busy ? 'Working…' : notice}</p>
    </>
  );
}

function Splits({ user, expenses }: Props) {
  const [rows, setRows] = useState<Split[]>([]);
  const [selected, setSelected] = useState('');
  const [share, setShare] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const source = expenses.find((e) => e.id === selected);
  useEffect(() => {
    const abort = new AbortController();
    void profileRequest<Split[]>(user, '/inbox/splits', { signal: abort.signal })
      .then(setRows)
      .catch((e) => {
        if (!abort.signal.aborted)
          setNotice(e instanceof ProfileError ? e.message : 'Could not open your requests.');
      });
    return () => abort.abort();
  }, [user]);
  async function send(path: string, payload: unknown) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await profileRequest(user, '/inbox/' + path, { method: 'POST', payload });
      setSelected('');
      setShare('');
      setNotice(
        path === 'splits'
          ? 'Request saved. If this address has a verified account, your friend can respond in Expenses → Split expenses.'
          : 'Request updated.',
      );
      setRows(await profileRequest<Split[]>(user, '/inbox/splits'));
    } catch (e) {
      setNotice(e instanceof ProfileError ? e.message : 'Reopen splits to check the latest status.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {rows.map((row) => {
        const sent = row.direction === 'sent';
        const actions =
          row.state === 'pending'
            ? sent
              ? ['cancel']
              : ['accept', 'decline']
            : sent && row.state === 'accepted'
              ? ['settle']
              : [];
        return (
          <article key={row.id}>
            <strong>
              {row.label} · {formatCurrency(row.share)}
            </strong>
            <p>
              {row.date} · {sent ? 'To' : 'From'} {row.other} · {row.state}
            </p>
            <p>
              Original payment {formatCurrency(row.total)}.{' '}
              {row.state === 'accepted'
                ? sent
                  ? 'They owe you this share.'
                  : 'You owe this share.'
                : !sent && row.state === 'pending'
                  ? 'Accept to add your share to expenses. No money moves.'
                  : ''}
            </p>
            {actions.map((action) => (
              <Button
                key={action}
                disabled={busy}
                variant="outline"
                onClick={() => send('decision', { id: row.id, action })}
              >
                {action === 'settle' ? 'Mark repaid' : action[0].toUpperCase() + action.slice(1)}
              </Button>
            ))}
          </article>
        );
      })}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!source) return;
          const values = new FormData(e.currentTarget);
          void send('splits', {
            expenseId: source.id,
            total: source.amount,
            share: Number(share),
            email: values.get('email'),
            label: values.get('label'),
          });
        }}
      >
        <label>
          Split a saved expense
          <select
            required
            value={selected}
            onChange={(e) => {
              const pick = expenses.find((x) => x.id === e.target.value);
              setSelected(e.target.value);
              setShare(pick ? (Math.floor(Math.round(pick.amount * 100) / 2) / 100).toFixed(2) : '');
            }}
          >
            <option value="">Choose a payment</option>
            {expenses
              .filter((e) => !e.billPaymentKey)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {describe(e)}
                </option>
              ))}
          </select>
        </label>
        {source && (
          <>
            <label>
              Friend’s verified FinBuddy email
              <input type="email" required name="email" />
            </label>
            <label>
              Shared note
              <input required name="label" maxLength={80} placeholder="Dinner" />
            </label>
            <label>
              Friend’s share (₹)
              <input
                required
                min="0.01"
                step="0.01"
                max={((Math.round(source.amount * 100) - 1) / 100).toFixed(2)}
                type="number"
                value={share}
                onChange={(e) => setShare(e.target.value)}
              />
            </label>
            <p>
              After acceptance, your share is {formatCurrency(Math.max(0, source.amount - Number(share)))}. Your
              friend sees your email, the payment date, note and both amounts.
            </p>
            <Button disabled={busy}>Send split request</Button>
          </>
        )}
      </form>
      <p role="status">{notice}</p>
    </>
  );
}
