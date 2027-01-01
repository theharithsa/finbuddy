import type { ReactNode } from 'react';
import { ProfileHub } from '@/features/profiles/ProfileHub';
import { useWorkspaceNavigation } from './useWorkspaceNavigation';
import { indiaDate, monthlyCash } from '../../../api/shared/planning';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { DeleteExpenseDialog } from '@/features/expenses/DeleteExpenseDialog';
import { toast } from 'sonner';
import { AddExpenseModal } from '@/components/AddExpenseModal';
import { EditExpenseModal } from '@/components/EditExpenseModal';
import { Button } from '@/components/ui/button';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useFirestoreData } from '@/hooks/useFirestoreData';
import { deleteOwnedReceipt, logOut } from '@/lib/firebase';
import { getAllCategories, getAllPeople, type Expense } from '@/lib/types';
import { LoginPage } from '@/features/account/LoginPage';
import { Ledger } from '@/features/workspace/Ledger';
import { profileRequest } from '../profiles/client';
import { Splits } from '@/features/expenses/Splits';
import { ExpenseInbox } from '@/features/expenses/ExpenseInbox';
import { Overview } from '@/features/workspace/Overview';
import { localDate, monthRange, shiftMonth } from '@/lib/finance-period';
import { useHouseholdData } from '@/hooks/useHouseholdData';
import { monthlyCheckIn, type BillOccurrence } from '@/lib/household';
import { MoneyHome } from '@/features/household/MoneyHome';
import { BillsPage } from '@/features/household/BillsPage';
import { SavingsPage } from '@/features/household/SavingsPage';
import { HouseholdEditor, type Editor } from '@/features/household/HouseholdEditor';
import { BillPaymentEditor } from '@/features/household/BillPaymentEditor';
import { ComingSoonPage } from '@/features/workspace/ComingSoonPage';
import { WorkspaceShell } from '@/features/workspace/WorkspaceShell';
import { SettingsPage } from '@/features/settings/SettingsPage';

const PlannerPage = lazy(() => import('@/features/finvision/PlannerPage'));

const BudgetManager = lazy(() => import('@/components/BudgetManager').then(({ BudgetManager }) => ({ default: BudgetManager })));
const RecurringTemplates = lazy(() => import('@/components/RecurringTemplates').then(({ RecurringTemplates }) => ({ default: RecurringTemplates })));
const CategoryManager = lazy(() => import('@/components/CategoryManager').then(({ CategoryManager }) => ({ default: CategoryManager })));
const PeopleManager = lazy(() => import('@/components/PeopleManager').then(({ PeopleManager }) => ({ default: PeopleManager })));

function Workspace({ user, profileMenu }: { user: User; profileMenu: ReactNode }) {
  const data = useFirestoreData();
  const household = useHouseholdData(user.uid);
  const shortcut = new URLSearchParams(location.search).get('action');
  const mainRef = useRef<HTMLElement>(null);
  const { page, navigate } = useWorkspaceNavigation(shortcut === 'view-budget' ? 'budgets' : shortcut === 'add-expense' ? 'expenses' : 'home', mainRef);
  const [adding, setAdding] = useState(shortcut === 'add-expense');
  const [entryEditor, setEntryEditor] = useState<Editor | null>(null);
  const [paymentEditor, setPaymentEditor] = useState<BillOccurrence | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [homeMonth, setHomeMonth] = useState<string | null>(null);
  const [range, setRange] = useState(() => monthRange(month));
  const [signingOut, setSigningOut] = useState(false);

  const people = getAllPeople([...data.customPeople, ...data.publicPeople]);
  const categories = getAllCategories(data.customCategories);
  const name = user.displayName || user.email || 'Your account';
  const photoUrl = user.providerData.find(({ providerId }) => providerId === 'google.com')?.photoURL || user.photoURL || undefined;

  const today = indiaDate();
  const currentMonth = today.slice(0, 7);
  const selectedMonth = page === 'home' ? homeMonth ?? currentMonth : currentMonth;
  const { range: selectedRange, throughDate, income: selectedIncome, spentPaise, bills, monthLabel } = monthlyCheckIn(selectedMonth, today, data.expenses, household.data);
  const [repayments, setRepayments] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (page !== 'home' || !user.emailVerified || !household.data.income.length) return;
    const controller = new AbortController();
    type Share = { direction: string; state: string; incomeId?: string; share: number };
    void profileRequest<Share[]>(user, '/inbox/splits', { signal: controller.signal })
      .then(rows => {
        const matched = new Map<string, number>();
        for (const row of rows) {
          if (row.direction === 'sent' && row.state === 'settled' && row.incomeId)
            matched.set(row.incomeId, Math.round(row.share * 100));
        }
        setRepayments(matched);
      })
      .catch(() => { if (!controller.signal.aborted) setRepayments(new Map()); });
    return () => controller.abort();
  }, [page, user, household.data.income]);
  const repaymentsPaise = selectedIncome.reduce((sum, entry) =>
    repayments.get(entry.id) === entry.amountPaise ? sum + entry.amountPaise : sum, 0);
  const householdPage = page === 'splits' || page === 'finvision' || page === 'home' || page === 'bills' || page === 'savings';
  const expenseDependentPage = page !== 'savings' && page !== 'ai-chat' && page !== 'explorer' && page !== 'settings';


  async function addExpense(values: Omit<Expense, 'id' | 'createdAt'>) {
    await data.addExpense(values);
    toast.success('Expense added');
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await logOut();
    } catch {
      toast.error('Could not sign out. Try again.');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <>
      <WorkspaceShell page={page} mainRef={mainRef} onNavigate={navigate} onAddExpense={() => setAdding(true)}
        addExpenseDisabled={data.loading || data.error} account={{ name, photoUrl, profileMenu, onSignOut: signOut, signingOut }}>
        {expenseDependentPage && data.error ? <section className="m3-empty" role="alert"><h1>Couldn’t load your workspace</h1><p>Check your connection and try again.</p><Button onClick={() => location.reload()}>Reload workspace</Button></section> :
          expenseDependentPage && data.loading ? <div className="m3-loading" role="status">Loading your workspace…</div> :
          householdPage && household.error ? <section className="m3-empty" role="alert"><h1>Couldn’t load household money</h1><p>Check your connection and try again.</p><Button onClick={household.retry}>Try again</Button></section> :
          householdPage && household.loading ? <div className="m3-loading" role="status">Loading household money…</div> : (
            <Suspense fallback={<div className="m3-loading" role="status">Opening this view…</div>}>
              {page === 'home' && <MoneyHome
                monthLabel={monthLabel}
                currentMonth={selectedMonth === currentMonth} today={throughDate}
                income={selectedIncome} spentPaise={spentPaise} repaymentsPaise={repaymentsPaise} bills={bills} holdings={household.data.holdings}
                onMonthChange={(direction) => {
                  const next = shiftMonth(selectedMonth, direction);
                  setHomeMonth(next >= currentMonth ? null : next);
                }}
                onEdit={setEntryEditor} onExpenses={() => { setMonth(selectedMonth); setRange(selectedRange); navigate('expenses'); }}
                onBills={() => navigate('bills')} onSavings={() => navigate('savings')} onPlanner={() => navigate('finvision')}
              />}
              {page === 'bills' && <BillsPage bills={household.data.bills} occurrences={bills} today={today} onEdit={setEntryEditor} onPay={setPaymentEditor} />}
              {page === 'savings' && <SavingsPage onPlan={() => navigate('finvision')} holdings={household.data.holdings} onEdit={setEntryEditor} />}
              {page === 'finvision' && <PlannerPage user={user} holdings={household.data.holdings} month={currentMonth}
                left={selectedIncome.length ? monthlyCash(selectedIncome, spentPaise, bills).left : null} onIncome={() => setEntryEditor({kind:'income'})} />}
              {page === 'splits' && <Splits key={user.uid} user={user} income={household.data.income} expenses={data.expenses} />}
              {page === 'settings' && <SettingsPage user={user} />}
              {page === 'dashboard' && <Overview expenses={data.expenses} budgets={data.budgets} categories={categories} month={month} onMonthChange={setMonth} onOpenLedger={() => { setRange(monthRange(month)); navigate('expenses'); }} onOpenBudgets={() => navigate('budgets')} onAddExpense={() => setAdding(true)} />}
              {page === 'expenses' && <Ledger expenses={data.expenses} categories={categories} people={people} range={range} onRangeChange={setRange} onEdit={setEditing} onDelete={setDeleting} onAdd={() => setAdding(true)}
                inbox={<ExpenseInbox key={user.uid} user={user} onSplits={() => navigate('splits')} expenses={data.expenses} categories={categories.map(c => c.name)} />} />}
              {page === 'budgets' && <BudgetManager budgets={data.budgets} expenses={data.expenses} onAddBudget={data.addBudget} onDeleteBudget={data.deleteBudget} onUpdateBudget={data.updateBudget} customCategories={data.customCategories} budgetTemplates={data.budgetTemplates} publicBudgetTemplates={data.publicBudgetTemplates} onAdoptBudgetTemplate={data.adoptBudgetTemplate} onAddBudgetTemplate={data.addBudgetTemplate} onUpdateBudgetTemplate={data.updateBudgetTemplate} onDeleteBudgetTemplate={data.deleteBudgetTemplate} />}
              {page === 'templates' && <RecurringTemplates userTemplates={data.templates} onAddExpense={addExpense} onAddTemplate={data.addTemplate} onUpdateTemplate={data.updateTemplate} onDeleteTemplate={data.deleteTemplate} customCategories={data.customCategories} customPeople={data.customPeople} publicPeople={data.publicPeople} />}
              {page === 'categories' && <CategoryManager customCategories={data.customCategories} publicCategories={data.publicCategories} onAddCategory={data.addCustomCategory} onUpdateCategory={data.updateCustomCategory} onDeleteCategory={data.deleteCustomCategory} onAdoptCategory={data.adoptCategory} />}
              {page === 'people' && <PeopleManager user={user} customPeople={data.customPeople} publicPeople={data.publicPeople} onAddPerson={data.addPerson} onUpdatePerson={data.updatePerson} onDeletePerson={data.deletePerson} onAdoptPerson={data.adoptPerson} />}
              {page === 'explorer' && <ComingSoonPage title="Metrics Explorer" description="For monthly spending patterns, open Overview from More." onHome={() => navigate('home')} />}
              {page === 'ai-chat' && <ComingSoonPage title="KautilyaAI" description="You can track your household money from Home in the meantime." onHome={() => navigate('home')} />}
            </Suspense>
          )}
      </WorkspaceShell>
      {entryEditor && <HouseholdEditor uid={user.uid} editor={entryEditor} onClose={() => setEntryEditor(null)} />}
      {paymentEditor && <BillPaymentEditor uid={user.uid} occurrence={paymentEditor} expenses={data.expenses} onClose={() => setPaymentEditor(null)} />}
      {adding && !data.loading && !data.error && <AddExpenseModal history={data.expenses} isOpen onClose={() => setAdding(false)} onAddExpense={addExpense} customCategories={data.customCategories} customPeople={data.customPeople} publicPeople={data.publicPeople} recentCategories={data.expenses.map(({ category }) => category)} />}
      {editing && <EditExpenseModal history={data.expenses} expense={editing} isOpen onClose={() => setEditing(null)} onUpdate={data.updateExpense} customCategories={data.customCategories} customPeople={data.customPeople} publicPeople={data.publicPeople} />}
      {deleting && <DeleteExpenseDialog mainRef={mainRef} onClose={() => setDeleting(null)} onDelete={async () => {
        await data.deleteExpense(deleting.id);
        if (deleting.receiptUrl) void deleteOwnedReceipt(user.uid, deleting.receiptUrl);
      }} />}
    </>
  );
}

function AppContent() {
  const { user, loading, redirectError } = useAuth();
  useEffect(() => {
    if (!user?.emailVerified || loading) return;
    const controller = new AbortController();
    void profileRequest<{count:number}>(user, '/inbox/claim', {method:'POST', payload:{}, signal:controller.signal})
      .then(({count}) => { if (count) toast.success(count+' shared expenses added. Review them in Friends & Splits.'); })
      .catch(() => { if (!controller.signal.aborted) toast.error('Could not check shared expenses. Open Friends & Splits to retry.'); });
    return () => controller.abort();
  }, [user,loading]);
  useEffect(() => {
    if (loading) return;
    const url = new URL(location.href);
    if (user && url.pathname.replace(/\/$/, '') === '/signin' && !url.searchParams.has('oobCode')) {
      history.replaceState(history.state, '', '/app' + url.search + url.hash);
    }
  }, [user, loading]);
  if (loading) return <div className="m3-loading m3-fullscreen" role="status">Opening FinBuddy…</div>;
  return user ? <ProfileHub key={user.uid} user={user} personal={menu => <Workspace user={user} profileMenu={menu} />} /> : <LoginPage redirectError={redirectError} />;
}

export default function AccountApp() {
  return <AuthProvider><AppContent /></AuthProvider>;
}
