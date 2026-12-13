import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Profile } from '../../../api/shared/profiles';
import type { Expense, Budget, BudgetTemplate, CustomCategory, Person, RecurringTemplate } from '@/lib/types';
import type { Income, Bill, Holding, BillPayment } from '@/lib/household';
import type { WorkspacePage } from '@/features/workspace/WorkspaceShell';
import { profilePath, profileRequest, readProfileList, ProfileError } from './client';

export interface SharedData {
  expenses: Expense[];
  budgets: Budget[];
  budgetTemplates: BudgetTemplate[];
  categories: CustomCategory[];
  people: Person[];
  templates: RecurringTemplate[];
  income: Income[];
  bills: Bill[];
  holdings: Holding[];
  payments: BillPayment[];
  apps: string[];
}
const empty: SharedData = {
  expenses: [],
  budgets: [],
  budgetTemplates: [],
  categories: [],
  people: [],
  templates: [],
  income: [],
  bills: [],
  holdings: [],
  payments: [],
  apps: [],
};
export function useSharedData(
  user: User,
  profile: Profile,
  page: WorkspacePage,
  expenseOpen: boolean,
  revision: number,
  refreshAccess: () => Promise<void>,
) {
  const [data, setData] = useState<SharedData>(empty);
  const [loadedPage, setLoadedPage] = useState<WorkspacePage | null>(null);
  const [error, setError] = useState('');
  const toolKey = profile.tools.join(',');
  useEffect(() => {
    let stopped = false,
      inFlight = false;
    const abort = new AbortController();
    const allowed = new Set(toolKey.split(','));
    function list<T>(active: boolean, resource: string) {
      return active
        ? readProfileList<T>(user, profile.id, resource, abort.signal)
        : Promise.resolve([] as T[]);
    }
    async function reload() {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const spend = allowed.has('expenses');
        const ledger =
          spend &&
          (expenseOpen || ['home', 'expenses', 'bills', 'budgets', 'dashboard', 'finvision'].includes(page));
        const labels =
          spend &&
          (expenseOpen ||
            ['expenses', 'people', 'categories', 'templates', 'budgets', 'dashboard'].includes(page));
        const [expenses, budgets, budgetTemplates, categories, people, templates, income, bills, holdings, payments, apps] =
          await Promise.all([
            list<Expense>(ledger, 'expenses'),
            list<Budget>(allowed.has('budgets') && ['budgets', 'dashboard'].includes(page), 'budgets'),
            list<BudgetTemplate>(allowed.has('budgets') && page === 'budgets', 'budget-templates'),
            list<CustomCategory>(labels, 'categories'),
            list<Person>(labels, 'people'),
            list<RecurringTemplate>(spend && page === 'templates', 'bill-templates'),
            list<Income>(allowed.has('income') && ['home', 'finvision'].includes(page), 'income'),
            list<Bill>(allowed.has('bills') && ['home', 'bills', 'finvision'].includes(page), 'bills'),
            list<Holding>(
              allowed.has('savings') && ['home', 'savings', 'finvision'].includes(page),
              'holdings',
            ),
            list<BillPayment>(
              spend && allowed.has('bills') && ['home', 'bills', 'finvision'].includes(page),
              'bill-payments',
            ),
            expenseOpen && spend
              ? profileRequest<{ name: string }[]>(user, profilePath(profile.id, '/expense-apps'), {
                  signal: abort.signal,
                })
              : Promise.resolve([]),
          ]);
        if (!stopped) {
          setData({
            expenses: expenses.sort((a, b) => (b.createdAt ?? b.date).localeCompare(a.createdAt ?? a.date)),
            budgets,
            budgetTemplates,
            categories,
            people,
            templates,
            income,
            bills,
            holdings,
            payments,
            apps: apps.map((a) => a.name),
          });
          setLoadedPage(page);
          setError('');
        }
      } catch (e) {
        if (!stopped) {
          setData(empty);
          setLoadedPage(null);
          setError(e instanceof Error ? e.message : 'Couldn’t load this profile.');
          if (e instanceof ProfileError && [401, 403].includes(e.status))
            void refreshAccess().catch(() => undefined);
        }
      } finally {
        inFlight = false;
      }
    }
    void reload();
    const visibleReload = () => {
      if (!document.hidden) void reload();
    };
    const timer = window.setInterval(visibleReload, 30000);
    window.addEventListener('focus', visibleReload);
    document.addEventListener('visibilitychange', visibleReload);
    return () => {
      stopped = true;
      abort.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', visibleReload);
      document.removeEventListener('visibilitychange', visibleReload);
    };
  }, [user, profile.id, toolKey, page, expenseOpen, revision, refreshAccess]);
  return { data, ready: loadedPage === page, error };
}
