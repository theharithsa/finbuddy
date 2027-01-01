import { useState, useEffect } from 'react';
import { formatCurrency } from '@/lib/types';
import './inbox.css';
interface Request {
  share: number;
  date: string;
  label: string;
  payTo?: string;
}
export default function GuestPayment() {
  const [item, show] = useState<Request>();
  const [error, fail] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const code = location.hash.slice(5);
    void fetch('/api/v1/inbox/guest', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        show((await response.json()) as Request);
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => abort.abort();
  }, []);
  return (
    <main className="guest-sheet">
      <strong>FinBuddy · Friends &amp; Splits</strong>
      {item ? (
        <>
          <h1>{formatCurrency(item.share)}</h1>
          <p>
            {item.label} · {item.date}
          </p>
          {item.payTo ? (
            <>
              <p>
                Pay to <strong>{item.payTo}</strong>
              </p>
              <p>
                Verify the UPI ID and recipient name with your friend before paying. Skip this step if you already
                paid.
              </p>
              <a
                className="guest-pay"
                href={
                  'upi://pay?' +
                  new URLSearchParams({
                    pa: item.payTo,
                    pn: item.payTo,
                    am: item.share.toFixed(2),
                    cu: 'INR',
                    tn: 'Shared expense',
                  }).toString()
                }
              >
                Open UPI app
              </a>
            </>
          ) : (
            <p>Pay your friend directly using their usual payment details.</p>
          )}
          <p>
            No account needed. Your friend confirms receipt in FinBuddy. Signing in with the invited email will add
            your share once.
          </p>
        </>
      ) : (
        <p role="status">
          {error
            ? 'This link has expired or is unavailable. Please check with your friend.'
            : 'Checking payment request…'}
        </p>
      )}
      <a href="/signin">Sign in to FinBuddy</a>
    </main>
  );
}
