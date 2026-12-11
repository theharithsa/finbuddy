import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { formatCurrency, getAllCategories, type RecurringTemplate } from '@/lib/types';
import type { SharedData } from './useSharedData';

export type CatalogPage = 'budgets' | 'categories' | 'people' | 'templates';
const config = {
  budgets: ['Budgets', 'budget', 'budgets'],
  categories: ['Categories', 'category', 'categories'],
  people: ['People', 'person', 'people'],
  templates: ['Recurring expenses', 'template', 'bill-templates'],
} as const;
type Row = {
  id: string;
  name: string;
  detail?: string;
  category?: string;
  amount?: number;
  description?: string;
  frequency?: string;
  color?: string;
  icon?: string;
  relationship?: string;
};
interface Props {
  page: CatalogPage;
  data: SharedData;
  canEdit: boolean;
  seeSpending: boolean;
  month: string;
  save: (path: string, method: string, data?: unknown) => Promise<void>;
  onLogTemplate: (template: RecurringTemplate) => void;
}
export function SharedCatalog({ page, data, canEdit, seeSpending, month, save, onLogTemplate }: Props) {
  const [edit, setEdit] = useState<Row | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, kind, resource] = config[page];
  const categories = getAllCategories(data.categories);
  let rows: Row[];
  if (page === 'budgets')
    rows = data.budgets.map((b) => {
      const used = data.expenses
        .filter((e) => e.category === b.category && e.date.startsWith(month))
        .reduce((s, e) => s + e.amount, 0);
      return {
        id: b.id,
        name: b.category,
        category: b.category,
        amount: b.limit,
        detail: (seeSpending ? formatCurrency(used) + ' spent · ' : '') + formatCurrency(b.limit) + ' limit',
      };
    });
  else if (page === 'templates')
    rows = data.templates.map((t) => ({ ...t, detail: formatCurrency(t.amount) + ' · ' + t.frequency }));
  else if (page === 'people')
    rows = data.people.map((person) => ({ ...person, detail: person.relationship }));
  else rows = data.categories;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const name = String(f.get('name') ?? '').trim(),
      category = String(f.get('category') ?? ''),
      amount = Number(f.get('amount'));
    let fields: object;
    if (page === 'budgets') fields = { category, limit: amount };
    else if (page === 'templates')
      fields = {
        name,
        category,
        amount,
        description: String(f.get('description') ?? ''),
        frequency: f.get('frequency'),
      };
    else
      fields = {
        name,
        color: edit?.color ?? '#5b4ba3',
        icon: edit?.icon ?? (page === 'people' ? 'person' : 'tag'),
        ...(page === 'people' && { relationship: String(f.get('relationship') ?? '') }),
      };
    try {
      await save(
        '/' + resource + (edit ? '/' + encodeURIComponent(edit.id) : ''),
        edit ? 'PATCH' : 'POST',
        fields,
      );
      setEdit(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="m3-page-heading">
        <div>
          <h1>{title}</h1>
        </div>
        {canEdit && (
          <Button
            onClick={() => {
              setEdit(null);
              setError('');
            }}
          >
            Add {kind}
          </Button>
        )}
      </header>
      <section className="m3-panel profile-stack">
        {!rows.length && <p>No {title.toLowerCase()} added to this profile yet.</p>}
        {rows.map((row) => (
          <div key={row.id} className="profile-person">
            <span>
              <strong>{row.name}</strong>
              {row.detail && <small>{' · ' + row.detail}</small>}
            </span>
            <span>
              {page === 'templates' && canEdit && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const t = data.templates.find((t) => t.id === row.id);
                    if (t) onLogTemplate(t);
                  }}
                >
                  Log expense
                </Button>
              )}
              {canEdit && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setEdit(row);
                    setError('');
                  }}
                >
                  Edit
                </Button>
              )}
            </span>
          </div>
        ))}
      </section>
      {edit !== undefined && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setEdit(undefined);
          }}
        >
          <DialogContent className="m3-expense-dialog">
            <DialogHeader>
              <DialogTitle>
                {edit ? 'Edit' : 'Add'} {kind}
              </DialogTitle>
              <DialogDescription>Save this {kind} in the current profile.</DialogDescription>
            </DialogHeader>
            <form className="money-form" onSubmit={submit}>
              {page !== 'budgets' && (
                <label className="m3-field">
                  <span>Name</span>
                  <input name="name" required maxLength={100} defaultValue={edit?.name} />
                </label>
              )}
              {(page === 'budgets' || page === 'templates') && (
                <>
                  <label className="m3-field">
                    <span>Category</span>
                    <select name="category" defaultValue={edit?.category}>
                      {[
                        ...new Set([
                          ...categories.map((c) => c.name),
                          ...(edit?.category ? [edit.category] : []),
                        ]),
                      ].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label className="m3-field">
                    <span>{page === 'budgets' ? 'Monthly limit' : 'Amount'} (₹)</span>
                    <input
                      name="amount"
                      type="number"
                      min=".01"
                      step=".01"
                      required
                      defaultValue={edit?.amount}
                    />
                  </label>
                </>
              )}
              {page === 'templates' && (
                <>
                  <label className="m3-field">
                    <span>Note</span>
                    <input name="description" defaultValue={edit?.description} />
                  </label>
                  <label className="m3-field">
                    <span>Frequency</span>
                    <select name="frequency" defaultValue={edit?.frequency ?? 'monthly'}>
                      {['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly'].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {page === 'people' && (
                <label className="m3-field">
                  <span>Relationship</span>
                  <input name="relationship" defaultValue={edit?.relationship} />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <Button type="submit" disabled={busy}>
                Save {kind}
              </Button>
              {edit && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm('Remove this ' + kind + '?')) return;
                    setBusy(true);
                    void save('/' + resource + '/' + encodeURIComponent(edit.id), 'DELETE')
                      .then(() => setEdit(undefined))
                      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t remove it.'))
                      .finally(() => setBusy(false));
                  }}
                >
                  Remove {kind}
                </Button>
              )}
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
