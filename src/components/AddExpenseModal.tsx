import { ExpenseEditor, type NewExpense } from '@/features/expenses/ExpenseEditor';
import { useAuth } from '@/contexts/AuthContext';
import type { ExpenseExample } from '@/features/expenses/receipt-suggestions';
import type { CustomCategory, Person } from '@/lib/types';

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddExpense: (expense: NewExpense) => Promise<void>;
  customCategories?: CustomCategory[];
  customPeople?: Person[];
  publicPeople?: Person[];
  recentCategories?: string[];
  history?: ExpenseExample[];
  initialAmount?: string;
  initialCategory?: string;
  initialDescription?: string;
}

export function AddExpenseModal({
  isOpen, onClose, onAddExpense, customPeople = [], publicPeople = [], ...props
}: AddExpenseModalProps) {
  const { user } = useAuth();
  if (!isOpen) return null;
  return (
    <ExpenseEditor
      {...props}
      userId={user?.uid}
      people={[...customPeople, ...publicPeople]}
      onClose={onClose}
      onSave={onAddExpense}
    />
  );
}
