import { useLocalSearchParams } from 'expo-router';

import { ExpenseFormScreen } from '@/components/ExpenseFormScreen';

export default function AddExpenseScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  if (!tripId) return null;
  return <ExpenseFormScreen tripId={tripId} />;
}