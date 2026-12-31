import { useLocalSearchParams } from 'expo-router';

import { LedgerScreen } from '@/components/LedgerScreen';

export default function TripDetailScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  if (!tripId) return null;
  return <LedgerScreen tripId={tripId} />;
}
