import { StyleSheet, Text, View } from 'react-native';

import { formatAmount } from '@/utils/money';
import { colors } from '@/theme/colors';

type Props = {
  spent: number;
  budget: number | null;
  currency: string;
  title?: string;
  emptyHint?: string;
};

export function BudgetProgress({
  spent,
  budget,
  currency,
  title = '예산',
  emptyHint = '예산을 설정하면 소진율을 볼 수 있어요.',
}: Props) {
  if (budget === null || budget <= 0) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.muted}>{emptyHint}</Text>
      </View>
    );
  }

  const ratio = spent / budget;
  const percent = Math.min(999, Math.round(ratio * 100));
  const over = spent > budget;
  const fillWidth = `${Math.min(100, ratio * 100)}%`;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.percent, over && styles.over]}>
          {percent}% {over ? '초과' : '사용'}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            over && styles.fillOver,
            { width: fillWidth as `${number}%` },
          ]}
        />
      </View>
      <Text style={styles.meta}>
        {formatAmount(spent, currency)} / {formatAmount(budget, currency)}
      </Text>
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
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontWeight: '700', color: colors.text },
  percent: { fontWeight: '700', color: colors.primaryDark },
  over: { color: colors.danger },
  muted: { marginTop: 6, color: colors.muted, fontSize: 13 },
  track: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.border,
    marginTop: 12,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 5 },
  fillOver: { backgroundColor: colors.danger },
  meta: { marginTop: 8, color: colors.muted, fontSize: 13 },
});