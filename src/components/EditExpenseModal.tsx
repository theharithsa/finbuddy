import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';
import { useAuth } from '@/contexts/AuthContext';
import type { ExpenseExample } from '@/features/expenses/receipt-suggestions';
import type { ExpenseUpdate } from '@/lib/firebase';
import type { CustomCategory, Expense, Person } from '@/lib/types';
import { toast } from 'sonner';

interface EditExpenseModalProps {
  expense: Expense;
  history?: ExpenseExample[];
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (expenseId: string, values: ExpenseUpdate) => Promise<void>;
  customCategories?: CustomCategory[];
  customPeople?: Person[];
  publicPeople?: Person[];
}

export function EditExpenseModal({
  expense, history, isOpen, onClose, onUpdate, customCategories, customPeople = [], publicPeople = [],
}: EditExpenseModalProps) {
  const { user } = useAuth();
  if (!isOpen) return null;
  return (
    <ExpenseEditor
      key={expense.id}
      userId={user?.uid}
      history={history}
      expense={expense}
      customCategories={customCategories}
      people={[...customPeople, ...publicPeople]}
      onClose={onClose}
      onSave={async (values) => {
        await onUpdate(expense.id, values);
        toast.success('Expense updated');
      }}
    />
  );
}
