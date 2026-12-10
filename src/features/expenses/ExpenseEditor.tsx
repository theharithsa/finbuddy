import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, ChevronDown, Paperclip, ReceiptText } from '@/components/brand/Icons';
import { ItemIcon } from '@/components/brand/ItemIcon';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ExpenseUpdate } from '@/lib/firebase';
import { appKey, appName, expensePlatforms, maxAppLength } from '../../../api/shared/expense-apps';
import { validateReceiptFile } from './receipt-file';
import { useReceiptScan } from './use-receipt-scan';
import type { ExpenseExample, ReceiptFields } from './receipt-suggestions';
import { localDate } from '@/lib/finance-period';
import { formatDate, getAllCategories, getAllPeople, type CustomCategory, type Expense, type Person } from '@/lib/types';

export type NewExpense = Omit<Expense, 'id' | 'createdAt'>;

interface ExpenseEditorProps {
  expense?: Expense;
  userId?: string;
  demo?: boolean;
  history?: ExpenseExample[];
  initialAmount?: string;
  initialCategory?: string;
  initialDescription?: string;
  recentCategories?: string[];
  customCategories?: CustomCategory[];
  people?: Person[];
  onClose: () => void;
  onSave: (values: NewExpense & Pick<ExpenseUpdate, '_removeReceipt'>) => Promise<void>;
}

export function ExpenseEditor({
  expense, userId, demo = false, history = [], initialAmount, initialCategory, initialDescription, recentCategories = [],
  customCategories = [], people = [], onClose, onSave,
}: ExpenseEditorProps) {
  const reader = useReceiptScan();
  const [savedApps, setSavedApps] = useState<string[]>([]);
  const [addingApp, setAddingApp] = useState(false);
  const [appListUnavailable, setAppListUnavailable] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void import('@/lib/firebase').then(({ getExpenseAppNames }) => getExpenseAppNames(userId)).then((names) => {
      if (active) setSavedApps(names);
    }).catch(() => { if (active) setAppListUnavailable(true); });
    return () => { active = false; };
  }, [userId]);
  const id = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const trigger = useRef(document.activeElement);
  const submitting = useRef(false);
  const today = localDate();
  const [draft, setDraft] = useState<Partial<ReceiptFields>>(() => ({
    amount: expense?.amount.toString() ?? initialAmount,
    category: expense?.category ?? initialCategory,
    description: (expense?.description === 'No description' ? '' : expense?.description) ?? initialDescription,
    date: expense?.date.slice(0, 10), platform: expense?.app,
  }));
  function change(field: keyof ReceiptFields, value: string) {
    setDraft((old) => ({ ...old, [field]: value }));
  }
  const amount = draft.amount ?? reader.suggestions.amount ?? '';
  const category = draft.category ?? reader.suggestions.category ?? '';
  const description = draft.description ?? reader.suggestions.description ?? '';
  const date = draft.date ?? reader.suggestions.date ?? today;
  const platform = draft.platform ?? reader.suggestions.platform ?? '';
  const [personIds, setPersonIds] = useState(expense?.peopleIds ?? []);
  const [file, setFile] = useState<File | null>(null);
  const [attachBill, setAttachBill] = useState(true);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const availablePeople = getAllPeople(people);
  const categories = getAllCategories(customCategories);
  const categoryNames = new Set(categories.map(({ name }) => name));
  const shortcuts = [...new Set([...recentCategories.filter((name) => categoryNames.has(name)), ...categories.map(({ name }) => name)])].slice(0, 4);
  const platforms = expensePlatforms([...savedApps, ...history.map((item) => item.app), expense?.app]).map(({ name }) => name);
  const existingReceipt = expense?.receiptUrl && !removeReceipt;
  const day = date === today ? 'Today' : formatDate(date);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || reader.busy) return;
    const rawAmount = amount.trim();
    const unchangedAmount = expense?.amount.toString() === rawAmount;
    const value = Number(rawAmount.replace(',', '.'));
    if ((!unchangedAmount && !/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(rawAmount)) || value <= 0 || !Number.isSafeInteger(Math.round(value * 100))) {
      setError('Enter a positive amount with up to two decimal places.');
      amountRef.current?.focus();
      return;
    }
    if (!category) {
      setError('Choose a category.');
      categoryRef.current?.focus();
      return;
    }
    if (!date) {
      setExpanded(true);
      setError('Choose a date.');
      return;
    }
    const enteredApp = appName(platform);
    if ((addingApp || platform) && !enteredApp) {
      setExpanded(true);
      setError('Enter an app name of up to 80 characters.');
      return;
    }
    const canonicalApp = platforms.find((name) => appKey(name) === appKey(enteredApp)) ?? enteredApp;
    if (!userId && !demo) {
      setError('Sign in to save an expense.');
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError('');
    let uploadedPath: string | undefined;
    try {
      let receiptUrl = existingReceipt ? expense?.receiptUrl : undefined;
      let receiptFileName = existingReceipt ? expense?.receiptFileName : undefined;
      if (file && attachBill && userId) {
        const { generateReceiptPath, uploadFile } = await import('@/lib/firebase');
        const path = generateReceiptPath(userId, file.name);
        uploadedPath = path;
        receiptUrl = await uploadFile(file, path);
        receiptFileName = file.name;
      }
      await onSave({
        amount: value,
        category,
        description: description.trim() || 'No description',
        date: expense && date === expense.date.slice(0, 10) ? expense.date : date,
        app: canonicalApp || (expense?.app ? '' : (expense || file ? undefined : 'Cash')),
        peopleIds: personIds,
        receiptUrl,
        receiptFileName,
        ...(expense?.receiptUrl && !receiptUrl && { _removeReceipt: true }),
      });
      uploadedPath = undefined;
      const replacedReceipt = expense?.receiptUrl;
      if (userId && replacedReceipt && replacedReceipt !== receiptUrl) {
        void import('@/lib/firebase').then(({ deleteOwnedReceipt }) => deleteOwnedReceipt(userId, replacedReceipt)).catch(() => undefined);
      }
      onClose();
    } catch {
      if (uploadedPath) await (await import('@/lib/firebase')).deleteFile(uploadedPath);
      setError('Couldn’t save the expense. Your entries are still here. Try again.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function changeReceipt(next: File | undefined) {
    if (!next) return;
    try {
      validateReceiptFile(next);
      setFile(next);
      setAttachBill(true);
      setExpanded(true);
      setError('');
      void reader.scan(next, [...categoryNames], platforms, history);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Choose an image or PDF up to 5 MB.');
    }
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !submitting.current) onClose(); }}>
      <DialogContent
        className="m3-expense-dialog"
        closeDisabled={saving}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          amountRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (trigger.current instanceof HTMLElement && trigger.current.isConnected) trigger.current.focus();
        }}
      >
        <DialogHeader>
          <span className="m3-dialog-icon"><ReceiptText size={22} /></span>
          <DialogTitle>{expense ? 'Edit expense' : 'Add expense'}</DialogTitle>
          <DialogDescription>{expense ? 'Update the details for this entry.' : demo ? 'Try a bill. Demo expenses last until you reload.' : 'Scan a bill or enter the amount yourself.'}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="m3-expense-form" noValidate>
          <div className="m3-receipt-field m3-scan-receipt">
            <label className="m3-field">
              <span><Paperclip size={16} /> {existingReceipt ? 'Replace receipt' : 'Scan a bill'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-describedby={id + '-file-help'} disabled={saving} onChange={(event) => { changeReceipt(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
            <small id={id + '-file-help'}>Photo or PDF · up to 5 MB · read on your device</small>
            {(file || existingReceipt) && <div className="m3-receipt-file">
              <span>{file?.name || expense?.receiptFileName || 'Attached receipt'}</span>
              <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => { if (file) { reader.reset(); setFile(null); } else setRemoveReceipt(true); }}>{file ? 'Clear file' : 'Remove receipt'}</Button>
            </div>}
            {file && userId && <label className="m3-attach-choice"><input type="checkbox" checked={attachBill} disabled={saving} onChange={(event) => setAttachBill(event.target.checked)} /> Attach this bill when saving</label>}
            {removeReceipt && !file && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setRemoveReceipt(false)}>Keep existing receipt</Button>}
            <span role="status" aria-live="polite">{reader.status}</span>
            {reader.busy && <Button type="button" variant="ghost" size="sm" onClick={() => reader.reset('Reading stopped. You can enter the expense below.')}>Enter manually</Button>}
          </div>
          <label className="m3-field m3-amount-field">
            <span>Amount</span>
            <div><span aria-hidden="true">₹</span><input ref={amountRef} inputMode="decimal" autoComplete="off" maxLength={16} placeholder="0.00" required disabled={saving} value={amount} onChange={(event) => change('amount', event.target.value)} /></div>
          </label>
          <div className="m3-expense-category">
            <label className="m3-field">
              <span id={id + "-category-label"}>Category</span>
              <select aria-labelledby={id + "-category-label"} ref={categoryRef} value={category} onChange={(event) => change('category', event.target.value)} required disabled={saving}>
                <option value="">Choose a category</option>
                {category && !categoryNames.has(category) && <option value={category}>{category}</option>}
                {categories.map(({ name }) => <option key={name}>{name}</option>)}
              </select>
            </label>
            {!expense && <div className="m3-chip-set" role="group" aria-label="Quick categories">
              {shortcuts.map((name) => (
                <button type="button" className="m3-chip" aria-pressed={category === name} key={name} disabled={saving} onClick={() => { change('category', name); setError(''); }}>
                  {category === name ? <Check size={15} /> : <ItemIcon value={categories.find((item) => item.name === name)?.icon} size={15} />}{name}
                </button>
              ))}
            </div>}
          </div>
          <label className="m3-field">
            <span>Note <small>Optional</small></span>
            <input autoComplete="off" placeholder="What was it for?" value={description} disabled={saving} onChange={(event) => change('description', event.target.value)} />
          </label>
          <button type="button" className="m3-expense-disclosure" aria-expanded={expanded} aria-controls={`${id}-details`} onClick={() => setExpanded(!expanded)} disabled={saving}>
            <CalendarDays size={18} /> <span>{day} · More details{existingReceipt && !expanded ? ' · Receipt attached' : ''}</span><ChevronDown size={18} />
          </button>
          <div className="m3-expense-details" id={`${id}-details`} hidden={!expanded}>
            <label className="m3-field">
              <span>Date</span><input type="date" value={date} disabled={saving} onChange={(event) => change('date', event.target.value)} />
            </label>
            <label className="m3-field">
              <span id={id + '-platform-label'}>App or payment method</span>
              <select aria-labelledby={id + '-platform-label'} value={addingApp ? '\u0000new' : platform} disabled={saving} onChange={(event) => {
                const isNew = event.target.value === '\u0000new';
                setAddingApp(isNew);
                change('platform', isNew ? '' : event.target.value);
              }}>
                <option value="">{file || expense ? 'Choose if known' : 'Cash (default)'}</option>
                <option value={'\u0000new'}>Add a new app…</option>
                {platform && !platforms.includes(platform) && !addingApp && <option>{platform}</option>}
                {platforms.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
            {addingApp && <label className="m3-field"><span>New app name</span>
              <input maxLength={maxAppLength} value={platform} disabled={saving} onChange={(event) => change('platform', event.target.value)} placeholder="e.g. Namma Yatri" />
              <small>Save the expense to remember this name.</small>
            </label>}
            {appListUnavailable && <small>Your saved app list couldn’t load. You can still type an app name.</small>}
            {availablePeople.length > 0 && <fieldset className="m3-people-field">
              <legend>People</legend>
              <div className="m3-chip-set">
                {availablePeople.map(({ id: personId, name, icon }) => {
                  const selected = personIds.includes(personId);
                  return <button type="button" key={personId} className="m3-chip" aria-pressed={selected} disabled={saving} onClick={() => setPersonIds((ids) => selected ? ids.filter((item) => item !== personId) : [...ids, personId])}>
                    {selected ? <Check size={15} /> : <ItemIcon value={icon} fallback="person" size={15} />}{name}
                  </button>;
                })}
              </div>
            </fieldset>}

          </div>
          {error && <p className="m3-field-error" role="alert">{error}</p>}
          <div className="m3-expense-actions">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving || reader.busy}>{saving ? 'Saving…' : expense ? 'Save changes' : 'Save expense'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
