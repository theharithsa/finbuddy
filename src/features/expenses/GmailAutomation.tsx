import { useState, useEffect } from 'react';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { profileRequest, ProfileError } from '../profiles/client';
interface Status {
  clientId?: string;
  enabled: boolean;
  attention: boolean;
  lastRun?: string;
  created: number;
  linked: number;
  credited: number;
  review: number;
}
type GoogleWindow = Window & {
  google?: {
    accounts?: {
      oauth2?: {
        initCodeClient(options: {
          client_id: string;
          scope: string;
          ux_mode: 'popup';
          hint?: string;
          callback: (result: { code?: string }) => void;
          error_callback: () => void;
        }): { requestCode: () => void };
      };
    };
  };
};
function oauth() {
  return (window as GoogleWindow).google?.accounts?.oauth2;
}
export function GmailAutomation({ user }: { user: User }) {
  const [state, set] = useState<Status>();
  const [note, notice] = useState('');
  const [busy, working] = useState(false);
  const [loaded, ready] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void profileRequest<Status>(user, '/inbox/gmail/status', { signal: abort.signal })
      .then((s) => {
        if (abort.signal.aborted) return;
        set(s);
        if (!s.enabled && s.clientId) {
          if (oauth()) ready(true);
          else {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.onload = () => ready(true);
            script.onerror = () =>
              notice('Google sign-in could not load. Try again or choose a bill manually.');
            document.head.append(script);
            abort.signal.addEventListener('abort', () => script.remove());
          }
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) notice('Automatic sync is unavailable. You can still choose bills below.');
      });
    return () => abort.abort();
  }, [user, refresh]);
  async function action(name: string, code?: string) {
    working(true);
    notice('');
    try {
      const next = await profileRequest<Status>(user, '/inbox/gmail/' + name, {
        method: 'POST',
        payload: code ? { code } : {},
      });
      set(next);
      if (name === 'disconnect') reload((v) => v + 1);
      if (name === 'disconnect')
        notice(
          'Sync stopped. Saved entries stay in your account. Check Google connections to remove any remaining permission.',
        );
    } catch (e) {
      notice(e instanceof ProfileError ? e.message : 'Check the connection and try again.');
    } finally {
      working(false);
    }
  }
  function connect() {
    const client = oauth();
    if (!client || !state?.clientId) return;
    working(true);
    const stop = () => {
      working(false);
      notice('Google permission was not completed.');
    };
    try {
      client
        .initCodeClient({
          client_id: state.clientId,
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
          ux_mode: 'popup',
          hint: user.email ?? undefined,
          callback: (r) => {
            if (r.code) void action('connect', r.code);
            else stop();
          },
          error_callback: stop,
        })
        .requestCode();
    } catch {
      stop();
    }
  }
  return (
    <section className="sync-card">
      <h3>Automatic bill import</h3>
      {state?.enabled ? (
        <>
          <p>
            {state.attention
              ? 'Sync needs attention. Retry or reconnect your account.'
              : state.lastRun
                ? 'Last checked ' + new Date(state.lastRun).toLocaleString('en-IN')
                : 'Waiting for the first check.'}
          </p>
          <p>
            Last batch · {state.created} added · {state.linked} linked · {state.credited} repayments ·{' '}
            {state.review} skipped for review
          </p>
          <Button disabled={busy} onClick={() => void action('sync')}>
            Check now
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => void action('disconnect')}>
            Disconnect
          </Button>
        </>
      ) : (
        state?.clientId && (
          <>
            <p>
              Give FinBuddy ongoing read access to your mailbox. We check recent bills and UPI notices on our
              server, even when the app is closed. The first scan covers 60 days.
            </p>
            <p>
              We save paid receipts from supported senders and link matching payments. Check skipped messages
              and attachments manually. We store an encrypted connection and financial entries, without
              archiving email bodies.
            </p>
            {state?.clientId && (
              <Button disabled={busy || !loaded} onClick={connect}>
                Enable automatic import
              </Button>
            )}
          </>
        )
      )}
      {busy && <p role="status">Checking Gmail…</p>}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
