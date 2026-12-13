import { useState, type RefObject } from 'react';
import { toast } from 'sonner';
import { Trash2 } from '@/components/brand/Icons';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

interface Props {
  mainRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onDelete: () => Promise<void>;
}

export function DeleteExpenseDialog({ mainRef, onClose, onDelete }: Props) {
  const [pending, setPending] = useState(false);
  async function confirm() {
    if (pending) return;
    setPending(true);
    try {
      await onDelete();
      toast.success('Expense deleted');
      onClose();
    } catch {
      toast.error('Could not delete the expense. Try again.');
    } finally {
      setPending(false);
    }
  }
  return (
    <AlertDialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <AlertDialogContent onCloseAutoFocus={event => { event.preventDefault(); mainRef.current?.focus({ preventScroll: true }); }}>
        <AlertDialogHeader>
          <span className="m3-dialog-icon"><Trash2 size={22} /></span>
          <AlertDialogTitle>Delete expense?</AlertDialogTitle>
          <AlertDialogDescription>This permanently removes the expense from this ledger.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={confirm}>{pending ? 'Deleting…' : 'Delete expense'}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
