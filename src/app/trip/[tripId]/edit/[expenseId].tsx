import { useLocalSearchParams } from 'expo-router';

import { ExpenseFormScreen } from '@/components/ExpenseFormScreen';

export default function EditExpenseScreen() {
  const { tripId, expenseId } = useLocalSearchParams<{ tripId: string; expenseId: string }>();
  if (!tripId || !expenseId) return null;
  return <ExpenseFormScreen tripId={tripId} expenseId={expenseId} />;
}