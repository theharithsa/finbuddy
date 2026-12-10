import { useEffect, useRef, useState } from 'react';
import { suggestReceipt, type ExpenseExample, type ReceiptFields } from './receipt-suggestions';

export function useReceiptScan() {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [suggestions, setSuggestions] = useState<Partial<ReceiptFields>>({});
  useEffect(() => () => current.current?.abort(), []);

  function reset(message = '') {
    current.current?.abort();
    current.current = null;
    setSuggestions({});
    setBusy(false);
    setStatus(message);
  }

  async function scan(file: File, categories: string[], apps: string[], history: ExpenseExample[]) {
    reset();
    const job = new AbortController();
    current.current = job;
    setBusy(true);
    setStatus('Reading the bill on this device…');
    const timer = window.setTimeout(() => {
      if (current.current === job) reset('Reading took too long. You can still enter the expense and save this receipt.');
    }, 75000);
    const cancelTimer = () => window.clearTimeout(timer);
    job.signal.addEventListener('abort', cancelTimer, { once: true });
    try {
      const { readReceipt } = await import('./receipt-reader');
      const text = await readReceipt(file, job.signal);
      if (current.current !== job || job.signal.aborted) return;
      const next = suggestReceipt(text, categories, apps, history);
      setSuggestions(next);
      setStatus(Object.values(next).some(Boolean)
        ? 'Bill read. Review the fields below before saving.'
        : 'No clear details found. Enter the expense below or choose a clearer bill.');
    } catch {
      if (!job.signal.aborted) setStatus('Couldn’t read this bill. Enter the details below or choose another file.');
    } finally {
      cancelTimer();
      job.signal.removeEventListener('abort', cancelTimer);
      if (current.current === job && !job.signal.aborted) { current.current = null; setBusy(false); }
    }
  }

  return { scan, reset, status, busy, suggestions };
}
