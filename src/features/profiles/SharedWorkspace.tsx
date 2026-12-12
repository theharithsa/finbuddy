import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { toast } from 'sonner';
import type { Profile } from '../../../api/shared/profiles';
import { indiaDate, monthlyCash } from '../../../api/shared/planning';
import { WorkspaceShell, type WorkspacePage } from '@/features/workspace/WorkspaceShell';
import { useWorkspaceNavigation } from '@/features/workspace/useWorkspaceNavigation';
import { Ledger } from '@/features/workspace/Ledger';
import { Overview } from '@/features/workspace/Overview';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { BillsPage } from '@/features/household/BillsPage';
import { SavingsPage } from '@/features/household/SavingsPage';
import { HouseholdEditor, type Editor } from '@/features/household/HouseholdEditor';
import { BillPaymentEditor } from '@/features/household/BillPaymentEditor';
import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';
import { MoneyHome } from '@/features/household/MoneyHome';
import { DeleteExpenseDialog } from '@/features/expenses/DeleteExpenseDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { logOut } from '@/lib/firebase';
import { monthRange, shiftMonth } from '@/lib/finance-period';
import { getAllCategories, getAllPeople, type Expense, type RecurringTemplate } from '@/lib/types';
import { monthlyCheckIn, type BillOccurrence } from '@/lib/household';
import { useSharedData } from './useSharedData';
import { profilePath, profileRequest, receiptBody } from './client';

const SharedCatalog = lazy(() => import('./SharedCatalog'));

const PlannerPage = lazy(() => import('@/features/finvision/PlannerPage'));
interface Props {
  user: User;
  profile: Profile;
  menu: ReactNode;
  refreshAccess: () => Promise<void>;
}
export default function SharedWorkspace({ user, profile, menu, refreshAccess }: Props) {
  const main = useRef<HTMLElement>(null);
  const navigation = useWorkspaceNavigation('home', main);
  const [revision, setRevision] = useState(0);
  const [expense, setExpense] = useState<{
    entry?: Expense;
    template?: RecurringTemplate;
    key: string;
  } | null>(null);
  const [entry, setEntry] = useState<Editor | null>(null);
  const [payment, setPayment] = useState<BillOccurrence | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [homeMonth, setHomeMonth] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Expense | null>(null);
  const [receiptFile, setReceiptFile] = useState<{ url: string; pdf: boolean }>();
  const [receiptError, setReceiptError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const today = indiaDate(),
    currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [range, setRange] = useState(() => monthRange(currentMonth));
  const can = (tool: Profile['tools'][number]) => profile.tools.includes(tool);
  const edit = profile.role !== 'viewer';
  const pages: WorkspacePage[] = ['home', 'settings'];
  if (can('expenses')) pages.push('expenses', 'categories', 'people', 'templates');
  if (can('budgets')) pages.push('budgets');
  if (can('expenses')) pages.push('dashboard');
  if (can('savings')) pages.push('savings');
  if (can('bills')) pages.push('bills');
  if (can('finvision')) pages.push('finvision');
  const page = pages.includes(navigation.page) ? navigation.page : 'home';
  const { data, ready, error } = useSharedData(user, profile, page, !!expense, revision, refreshAccess);
  const path = profilePath(profile.id);
  const selectedMonth = page === 'home' ? homeMonth ?? currentMonth : currentMonth;
  const { range: selectedRange, throughDate, income: visibleIncome, spentPaise: spent, bills, monthLabel } = monthlyCheckIn(selectedMonth, today, data.expenses, data);
  const categories = getAllCategories(data.categories),
    people = getAllPeople(data.people);
  const refresh = () => setRevision((v) => v + 1);
  async function save(route: string, method: string, payload?: unknown, key?: string) {
    await profileRequest(user, path + route, {
      method,
      payload,
      key: key ?? (method === 'POST' ? crypto.randomUUID() : undefined),
    });
    refresh();
  }
  function addExpense() {
    setExpense({ key: crypto.randomUUID() });
  }
  useEffect(() => {
    if (!receipt) return;
    const abort = new AbortController();
    let url = '';
    void profileRequest<Blob>(user, path + '/expenses/' + encodeURIComponent(receipt.id) + '/receipt', {
      binary: true,
      signal: abort.signal,
    })
      .then((file) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(file);
        setReceiptFile({ url, pdf: file.type === 'application/pdf' });
      })
      .catch(() => {
        if (!abort.signal.aborted) setReceiptError('This receipt could not be opened.');
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [receipt, user, path]);
  const spendingButton = can('expenses') && edit ? addExpense : undefined;
  return (
    <>
      <WorkspaceShell
        page={page}
        mainRef={main}
        onNavigate={navigation.navigate}
        visiblePages={pages}
        onAddExpense={spendingButton}
        addExpenseDisabled={!ready || Boolean(error)}
        account={{
          name: user.displayName || 'FinBuddy member',
          photoUrl: user.providerData.find(({ providerId }) => providerId === 'google.com')?.photoURL || user.photoURL || undefined,
          profileMenu: menu,
          signingOut,
          onSignOut: () => {
            setSigningOut(true);
            void logOut()
              .catch(() => toast.error('Couldn’t sign out.'))
              .finally(() => setSigningOut(false));
          },
        }}
      >
        {page === 'settings' ? (
          <SettingsPage user={user} profile={profile} />
        ) : error ? (
          <section role="alert" className="m3-empty">
            <h1>Couldn’t load {profile.name}</h1>
            <p>{error}</p>
            <Button onClick={refresh}>Retry</Button>
          </section>
        ) : !ready ? (
          <p role="status">Opening {profile.name}…</p>
        ) : (
          <>
            {page === 'home' && <>
              <MoneyHome profile={profile} monthLabel={monthLabel}
                currentMonth={selectedMonth === currentMonth} today={throughDate}
                income={visibleIncome} spentPaise={spent} bills={bills} holdings={data.holdings}
                showIncome={can('income')} onEdit={edit ? setEntry : undefined}
                onMonthChange={direction => setHomeMonth(shiftMonth(selectedMonth, direction))}
                onExpenses={can('expenses') ? () => { setRange(selectedRange); navigation.navigate('expenses'); } : undefined}
                onBills={can('bills') ? () => navigation.navigate('bills') : undefined}
                onSavings={can('savings') ? () => navigation.navigate('savings') : undefined}
                onPlanner={can('finvision') ? () => navigation.navigate('finvision') : undefined}
              />
              {can('budgets') && !can('expenses') && <Button variant="secondary" onClick={() => navigation.navigate('budgets')}>View budgets</Button>}
            </>}
            {page === 'expenses' && (
              <Ledger
                expenses={data.expenses}
                categories={categories}
                people={people}
                range={range}
                onRangeChange={setRange}
                onAdd={spendingButton}
                onEdit={edit ? (e) => setExpense({ entry: e, key: crypto.randomUUID() }) : undefined}
                onReceipt={(item) => {
                  setReceiptFile(undefined);
                  setReceiptError('');
                  setReceipt(item);
                }}
                onDelete={edit ? setDeleting : undefined}
              />
            )}
            {page === 'dashboard' && (
              <Overview
                expenses={data.expenses}
                budgets={data.budgets}
                categories={categories}
                month={month}
                onMonthChange={setMonth}
                onOpenLedger={() => { setRange(monthRange(month)); navigation.navigate('expenses'); }}
                showBudgets={can('budgets')}
                onOpenBudgets={can('budgets') ? () => navigation.navigate('budgets') : undefined}
                onAddExpense={spendingButton}
              />
            )}
            {page === 'bills' && <BillsPage bills={data.bills} occurrences={bills} today={today}
              showPayments={can('expenses')} onEdit={edit ? setEntry : undefined}
              onPay={edit && can('expenses') ? setPayment : undefined} />}
            {page === 'savings' && (
              <SavingsPage
                holdings={data.holdings}
                onEdit={edit ? setEntry : undefined}
                onPlan={can('finvision') ? () => navigation.navigate('finvision') : undefined}
              />
            )}
            {page === 'finvision' && (
              <Suspense fallback={<p>Opening FinVision…</p>}>
                <PlannerPage
                  user={user}
                  profileId={profile.id}
                  readOnly={!edit}
                  holdings={data.holdings}
                  month={currentMonth}
                  left={
                    can('expenses') && can('income') && can('bills') && visibleIncome.length
                      ? monthlyCash(visibleIncome, spent, bills).left
                      : null
                  }
                  onIncome={can('income') && edit ? () => setEntry({ kind: 'income' }) : undefined}
                />
              </Suspense>
            )}
            {(page === 'budgets' || page === 'categories' || page === 'people' || page === 'templates') && (
              <Suspense fallback={<p role="status">Opening library…</p>}><SharedCatalog
                key={page}
                page={page}
                data={data}
                canEdit={edit}
                user={user} profileId={profile.id}
                seeSpending={can('expenses')}
                save={save}
                onLogTemplate={(t) => setExpense({ template: t, key: crypto.randomUUID() })}
              /></Suspense>
            )}
          </>
        )}
      </WorkspaceShell>
      {expense && (
        <ExpenseEditor
          key={expense.key}
          userId={user.uid}
          shared={{ name: profile.name, apps: data.apps }}
          expense={expense.entry}
          initialAmount={expense.template?.amount.toString()}
          initialCategory={expense.template?.category}
          initialDescription={expense.template?.description}
          customCategories={data.categories}
          people={data.people}
          recentCategories={data.expenses.map(item => item.category)}
          history={data.expenses}
          onClose={() => setExpense(null)}
          onSave={async (values, file) => {
            const fields = {
              amount: values.amount,
              category: values.category,
              description: values.description,
              date: values.date.slice(0, 10),
              app: values.app,
              peopleIds: values.peopleIds,
              receipt: file ? await receiptBody(file) : file,
            };
            await save(
              '/expenses' + (expense.entry ? '/' + encodeURIComponent(expense.entry.id) : ''),
              expense.entry ? 'PATCH' : 'POST',
              fields,
              expense.key,
            );
            toast.success(expense.entry ? 'Expense updated' : 'Expense added to ' + profile.name);
          }}
        />
      )}
      {deleting && <DeleteExpenseDialog mainRef={main} onClose={() => setDeleting(null)}
        onDelete={() => save('/expenses/' + encodeURIComponent(deleting.id), 'DELETE')} />}
      {entry && (
        <HouseholdEditor
          uid={user.uid}
          editor={entry}
          onClose={() => setEntry(null)}
          saveEntry={async (_uid, kind, fields, id) =>
            save('/' + kind + (id ? '/' + encodeURIComponent(id) : ''), id ? 'PATCH' : 'POST', fields)
          }
          removeEntry={async (_uid, kind, id) => save('/' + kind + '/' + encodeURIComponent(id), 'DELETE')}
        />
      )}
      {payment && (
        <BillPaymentEditor
          uid={user.uid}
          occurrence={payment}
          expenses={data.expenses}
          onClose={() => setPayment(null)}
          savePayment={async (_uid, id, dueDate, input) => {
            const result = await profileRequest<{ status: 'recorded' | 'already-recorded' }>(
              user,
              path + '/bills/' + encodeURIComponent(id) + '/payments',
              { method: 'POST', payload: { dueDate, ...input } },
            );
            refresh();
            return result.status;
          }}
        />
      )}
      {receipt && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setReceipt(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Receipt</DialogTitle>
              <DialogDescription>{receipt.receiptFileName || receipt.description}</DialogDescription>
            </DialogHeader>
            {receiptFile ? (
              receiptFile.pdf ? (
                <iframe sandbox="" src={receiptFile.url} title="Receipt PDF" className="m3-receipt-preview" />
              ) : (
                <img src={receiptFile.url} alt="Expense receipt" className="m3-receipt-preview" />
              )
            ) : (
              <p role="status">{receiptError || 'Opening receipt…'}</p>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
