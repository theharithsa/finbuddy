import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GmailAutomation } from './GmailAutomation';
import { Splits } from './Splits';
import { billCandidates } from './bill-candidates';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency, type Expense } from '@/lib/types';
import { ProfileError, profileRequest } from '../profiles/client';
import { suggestReceipt } from './receipt-suggestions';
import type { GmailBill } from './gmail-bills';
import './inbox.css';

const describe = (e: Expense) => e.date.slice(0, 10) + ' · ' + e.description + ' · ' + formatCurrency(e.amount);
interface Props {
  user: User;
  expenses: Expense[];
  categories: string[];
  income?: { id: string; date: string; amountPaise: number; name: string }[];
}
export function ExpenseInbox(props: Props) {
  const [panel, setPanel] = useState<'gmail' | 'split'>();
  return (
    <div className="inbox-actions">
      <Button variant="outline" onClick={() => setPanel('gmail')}>
        Import from Gmail
      </Button>
      <Button variant="outline" onClick={() => setPanel('split')}>
        Friends & Splits
      </Button>
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(undefined);
        }}
      >
        {panel && (
          <DialogContent className="expense-inbox" data-dt-mask="true">
            <DialogHeader>
              <DialogTitle>{panel === 'gmail' ? 'Bills from Gmail' : 'Friends & Splits'}</DialogTitle>
              <DialogDescription>
                {panel === 'gmail'
                  ? 'Choose a bill, then check for an existing SMS payment.'
                  : 'Keep the full payment and track each friend’s share.'}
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
      {!draft && !messages && <GmailAutomation user={user} />}
      {!messages && !draft && (
        <>
          <p>
            Google asks for read access to your mailbox. FinBuddy checks up to ten matching subjects from the last
            30 days and reads only the bill you select. Review the suggested details before saving.
          </p>
          <p>
            Closing this window ends manual browsing. Automatic import runs until disconnected. Remove access in{' '}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
              Google connections
            </a>
            .
          </p>
          <Button disabled={busy} onClick={connect}>
            Choose bills manually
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
