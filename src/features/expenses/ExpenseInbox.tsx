import { useEffect, useRef, useState, type FormEvent } from 'react';
import { firebaseEnvironment } from '@/lib/firebase-environment';
import { GmailAutomation } from './GmailAutomation';

import { billCandidates } from './bill-candidates';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency, type Expense } from '@/lib/types';
import { ProfileError, profileRequest } from '../profiles/client';
import { suggestReceipt } from './receipt-suggestions';
import type { GmailBill } from './gmail-bills';
import './inbox.css';

const describe = (e: Expense) =>
  e.date.slice(0, 10) + ' · ' + e.description + ' · ' + formatCurrency(e.amount);
interface Props {
  user: User;
  expenses: Expense[];
  categories: string[];
  onSplits: () => void;
}
export function ExpenseInbox(props: Props) {
  const [panel, setPanel] = useState<'gmail'>();
  // Both manual and automatic import require Google's restricted Gmail scope.
  if (firebaseEnvironment !== 'preprod') {
    return (
      <div className="inbox-actions">
        <Button variant="outline" onClick={props.onSplits}>
          Friends & Splits
        </Button>
      </div>
    );
  }
  return (
    <div className="inbox-actions">
      <Button variant="outline" onClick={() => setPanel('gmail')}>
        Import from Gmail
      </Button>
      <Button variant="outline" onClick={props.onSplits}>
        Friends & Splits
      </Button>
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(undefined);
        }}
      >
        {panel && (
          <DialogContent className="expense-inbox mail-review" data-dt-mask="true">
            <DialogHeader>
              <DialogTitle>Bills from Gmail</DialogTitle>
              <DialogDescription>
                Review a receipt before you add it, or link a payment already in Expenses.
              </DialogDescription>
            </DialogHeader>
            <Bills {...props} />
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
  const [more, setMore] = useState<Awaited<ReturnType<typeof import('./gmail-bills').gmailBills>>['more']>();
  const [preview, setPreview] = useState<{
    mail: GmailBill;
    body: string;
    text: string;
    attachmentFailed?: boolean;
    attachment: boolean;
  }>();
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState<{
    key: string;
    amount: string;
    date: string;
    description: string;
    category: string;
  }>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (preview) back.current?.focus();
  }, [preview]);
  async function connect() {
    setBusy(true);
    setNotice('');
    try {
      controller.current = new AbortController();
      const { gmailBills } = await import('./gmail-bills');
      controller.current.signal.throwIfAborted();
      const page = await gmailBills(user, controller.current.signal);
      setMessages(page.items);
      setMore(() => page.more);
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
      const { key, text, body, attachment, attachmentFailed } = await message.scan();
      const hint = suggestReceipt(text, categories, [], expenses);
      setDraft({
        key,
        amount: hint.amount ?? '',
        date: hint.date ?? '',
        description: hint.description ?? '',
        category: hint.category ?? '',
      });
      setPreview({ mail: message, text, body, attachment, attachmentFailed });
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
      setPreview(undefined);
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
      {!messages && (
        <>
          <section className="manual-mail">
            <strong>Review one bill at a time</strong>
            <p>
              Browse matching senders, dates and subjects from the past 60 days. Only the email you choose
              opens here.
            </p>
            <Button disabled={busy} onClick={connect}>
              Choose bills manually
            </Button>
          </section>
          <GmailAutomation user={user} />
          <p>
            Closing ends manual browsing. Automatic import continues until disconnected. Manage access in{' '}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
              Google connections
            </a>
            .
          </p>
        </>
      )}
      {messages && !draft && (
        <>
          <button
            className="mail-back"
            onClick={() => {
              controller.current?.abort();
              setMessages(undefined);
              setMore(undefined);
              setFilter('');
              setNotice('');
            }}
            disabled={busy}
          >
            ← Import options
          </button>
          <label>
            Last 60 days · {messages.length} loaded
            <input
              type="search"
              placeholder="Filter loaded bills by sender or subject"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          {!messages.length && <p>No matching bills in the last 60 days.</p>}
          {messages
            .filter((m) => (m.sender + ' ' + m.title).toLowerCase().includes(filter.trim().toLowerCase()))
            .map((m) => (
              <button className="bill-subject" key={m.id} disabled={busy} onClick={() => choose(m)}>
                <span className="share-line">
                  <bdi>{m.sender}</bdi>
                  <time>{m.date}</time>
                </span>
                <strong>{m.title}</strong>
              </button>
            ))}
          {messages.length > 0 &&
            !messages.some((m) =>
              (m.sender + ' ' + m.title).toLowerCase().includes(filter.trim().toLowerCase()),
            ) && <p>No match in loaded messages.</p>}
          {more && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setNotice('');
                try {
                  const page = await more();
                  setMessages([...messages, ...page.items]);
                  setMore(() => page.more);
                } catch {
                  setNotice('Could not load older bills. Try again.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Load older bills
            </Button>
          )}
        </>
      )}
      {draft && preview && (
        <>
          <button
            ref={back}
            className="mail-back"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setPreview(undefined);
              setNotice('');
            }}
          >
            ← Back to bills
          </button>
          <div className="review-columns">
            <section className="mail-paper">
              <strong>{preview.mail.title}</strong>
              <p>
                <bdi>{preview.mail.sender}</bdi> · {preview.mail.date}
              </p>
              {preview.attachmentFailed && (
                <p role="status">Attachment unavailable. Check the message text before saving.</p>
              )}
              <div tabIndex={0} className="mail-text">
                {preview.body || (!preview.attachment && preview.text)}
                {preview.attachment && (
                  <>
                    <h3>Attachment text</h3>
                    {preview.text}
                  </>
                )}
              </div>
            </section>
            <form onSubmit={submit}>
              <h3>Check expense details</h3>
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
                  <select
                    key={draft.amount + draft.date + suggested}
                    required
                    name="match"
                    defaultValue={suggested}
                  >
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
          </div>
        </>
      )}
      <p role="status">
        {busy ? (draft ? 'Saving…' : messages ? 'Reading Gmail…' : 'Opening Gmail…') : notice}
      </p>
    </>
  );
}
