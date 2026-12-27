import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { useDatabase } from '@/context/DatabaseContext';
import { deleteTrip, listTrips } from '@/db/database';
import type { TripSummary } from '@/types';
import { formatAmount } from '@/utils/money';
import { colors } from '@/theme/colors';

export default function TripsScreen() {
  const router = useRouter();
  const { settings, dataVersion, bumpVersion } = useDatabase();
  const [trips, setTrips] = useState<TripSummary[]>([]);

  const load = useCallback(async () => {
    const rows = await listTrips();
    setTrips(rows);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load, dataVersion]),
  );

  const onDelete = (trip: TripSummary) => {
    Alert.alert('여행 삭제', `"${trip.name}"과 모든 지출을 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          await deleteTrip(trip.id);
          bumpVersion();
          await load();
        },
      },
    ]);
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={styles.title}>SnapSplit</Text>
        <Text style={styles.subtitle}>영수증·환율·가계부 (로컬 저장)</Text>
      </View>

      <PrimaryButton label="새 여행" onPress={() => router.push('/trip/new')} style={styles.cta} />

      {trips.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>아직 여행이 없어요</Text>
          <Text style={styles.emptyBody}>
            새 여행으로 일정을 만들고 영수증·지출을 기록해 보세요.
          </Text>
        </View>
      ) : (
        trips.map((trip) => (
          <Pressable
            key={trip.id}
            onPress={() => router.push(`/trip/${trip.id}`)}
            onLongPress={() => onDelete(trip)}
            style={styles.card}
          >
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{trip.name}</Text>
              <Text style={styles.cardCurrency}>{trip.defaultCurrency}</Text>
            </View>
            <Text style={styles.cardMeta}>
              {trip.expenseCount}건 · 합계 {formatAmount(trip.totalBase, settings.baseCurrency)}
            </Text>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 8, marginBottom: 20 },
  title: { fontSize: 28, fontWeight: '800', color: colors.primaryDark },
  subtitle: { marginTop: 4, color: colors.muted, fontSize: 15 },
  cta: { marginBottom: 20 },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  emptyBody: { marginTop: 8, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 },
  cardCurrency: { fontWeight: '700', color: colors.primary },
  cardMeta: { marginTop: 8, color: colors.muted },
});