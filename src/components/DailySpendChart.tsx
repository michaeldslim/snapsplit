import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { DailySpendPoint } from '@/utils/dailySpend';
import { computeDailyChartScale } from '@/utils/dailyChartScale';
import { formatAmount } from '@/utils/money';
import { colors } from '@/theme/colors';

type Props = {
  points: DailySpendPoint[];
  currency: string;
  dailyBudgetBase: number | null | undefined;
  /** false면 하루 예상 입력 안내를 숨김 (일상 탭) */
  showTargetHint?: boolean;
};

const CHART_HEIGHT = 120;
const MIN_BAR = 6;

export function DailySpendChart({
  points,
  currency,
  dailyBudgetBase,
  showTargetHint = true,
}: Props) {
  if (points.length === 0) return null;

  const hasTarget = dailyBudgetBase != null && dailyBudgetBase > 0;
  const scale = hasTarget ? computeDailyChartScale(currency, dailyBudgetBase) : null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>일별 지출</Text>
      {scale ? (
        <Text style={styles.subtitle}>{scale.caption}</Text>
      ) : showTargetHint ? (
        <Text style={styles.subtitle}>
          위에서 하루 예상 금액({currency})을 입력·저장하면 막대가 그 금액 대비로 표시됩니다.
        </Text>
      ) : (
        <Text style={styles.subtitle}>날짜별 지출 금액입니다.</Text>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {points.map((point) => {
          if (!scale) {
            return (
              <View key={point.dayKey} style={styles.col}>
                <Text style={styles.amountOnly}>{formatAmount(point.total, currency, true)}</Text>
                <Text style={styles.label}>{point.label}</Text>
              </View>
            );
          }

          const ratio = point.total / scale.scaleMax;
          const over = ratio > 1;
          const height = Math.max(MIN_BAR, Math.min(CHART_HEIGHT, ratio * CHART_HEIGHT));

          return (
            <View key={point.dayKey} style={styles.col}>
              <Text style={styles.amount} numberOfLines={1}>
                {formatAmount(point.total, currency, true)}
              </Text>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, over && styles.barFillOver, { height }]} />
              </View>
              <Text style={styles.label}>{point.label}</Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  title: { fontWeight: '700', marginBottom: 4, color: colors.text },
  subtitle: { fontSize: 12, color: colors.muted, lineHeight: 17, marginBottom: 12 },
  scroll: { alignItems: 'flex-end', gap: 12, paddingBottom: 4 },
  col: { width: 56, alignItems: 'center' },
  amount: { fontSize: 10, color: colors.muted, marginBottom: 4, maxWidth: 56 },
  amountOnly: { fontSize: 12, fontWeight: '600', color: colors.text, marginBottom: 8 },
  barTrack: {
    height: CHART_HEIGHT,
    width: 28,
    justifyContent: 'flex-end',
    backgroundColor: colors.border,
    borderRadius: 8,
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: 8,
  },
  barFillOver: { backgroundColor: colors.danger },
  label: { marginTop: 6, fontSize: 12, fontWeight: '600', color: colors.text },
});