import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { BudgetProgress } from '@/components/BudgetProgress';
import { DailySpendChart } from '@/components/DailySpendChart';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '@/constants/categories';
import { useDatabase } from '@/context/DatabaseContext';
import {
  deleteExpense,
  getCategoryBreakdown,
  getTrip,
  getTripTotals,
  listExpenses,
  updateTripBudgets,
  updateTripName,
} from '@/db/database';
import { shareTripExpensesCsv } from '@/services/exportCsv';
import type { Expense, Trip } from '@/types';
import { groupExpensesByLocalDay, monthLabelFromStartDate } from '@/utils/dailySpend';
import { baseCurrencyForLedger } from '@/utils/ledgerCurrency';
import { formatAmount, parseAmountInput, paymentMethodLabel } from '@/utils/money';
import { colors } from '@/theme/colors';

type Props = {
  tripId: string;
};

export function LedgerScreen({ tripId }: Props) {
  const router = useRouter();
  const { settings, dataVersion, bumpVersion } = useDatabase();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [totalBase, setTotalBase] = useState(0);
  const [breakdown, setBreakdown] = useState<{ category: string; total: number }[]>([]);
  const [nameText, setNameText] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [dailyBudgetText, setDailyBudgetText] = useState('');
  const [budgetMessage, setBudgetMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!tripId) return;
    const [t, list, totals, cats] = await Promise.all([
      getTrip(tripId),
      listExpenses(tripId),
      getTripTotals(tripId),
      getCategoryBreakdown(tripId),
    ]);
    setTrip(t);
    setExpenses(list);
    setTotalBase(totals.totalBase);
    setBreakdown(cats);
    setNameText(t?.name ?? '');
    setBudgetText(t?.budgetBase != null ? String(t.budgetBase) : '');
    setDailyBudgetText(t?.dailyBudgetBase != null ? String(t.dailyBudgetBase) : '');
  }, [tripId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load, dataVersion]),
  );

  const isDaily = trip?.kind === 'daily';
  const dailyPoints = useMemo(() => groupExpensesByLocalDay(expenses), [expenses]);
  const monthLabel = monthLabelFromStartDate(trip?.startDate ?? null, trip?.name ?? '');
  const baseCurrency = trip
    ? baseCurrencyForLedger(trip.kind, settings)
    : settings.tripBaseCurrency;

  const removeExpense = (expense: Expense) => {
    Alert.alert('지출 삭제', `"${expense.title}"을 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          await deleteExpense(expense.id);
          bumpVersion();
          await load();
        },
      },
    ]);
  };

  const saveLedgerSettings = async () => {
    if (!trip) return;
    if (!nameText.trim()) {
      setBudgetMessage('이름을 입력해 주세요.');
      return;
    }
    let budgetBase: number | null = null;
    if (budgetText.trim()) {
      const parsed = parseAmountInput(budgetText);
      if (parsed === null) {
        setBudgetMessage('예산 금액을 확인해 주세요.');
        return;
      }
      budgetBase = parsed;
    }
    let dailyBudgetBase: number | null = trip.dailyBudgetBase;
    if (!isDaily) {
      dailyBudgetBase = null;
      if (dailyBudgetText.trim()) {
        const parsed = parseAmountInput(dailyBudgetText);
        if (parsed === null || parsed <= 0) {
          setBudgetMessage('하루 예상 금액을 확인해 주세요. 비우면 차트 막대를 숨깁니다.');
          return;
        }
        dailyBudgetBase = parsed;
      }
    }
    await updateTripName(trip.id, nameText);
    await updateTripBudgets(trip.id, budgetBase, dailyBudgetBase);
    bumpVersion();
    setBudgetMessage(
      isDaily ? '이름·예산을 저장했습니다.' : '이름·예산·하루 예상 금액을 저장했습니다.',
    );
    await load();
  };

  const exportCsv = async () => {
    if (!trip) return;
    setExporting(true);
    try {
      await shareTripExpensesCsv(trip, expenses);
    } catch (e) {
      Alert.alert('내보내기 실패', e instanceof Error ? e.message : 'CSV를 만들 수 없습니다.');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (!budgetMessage) return;
    const t = setTimeout(() => setBudgetMessage(null), 2500);
    return () => clearTimeout(t);
  }, [budgetMessage]);

  if (!trip) {
    return (
      <Screen>
        <Text style={styles.loading}>불러오는 중…</Text>
      </Screen>
    );
  }

  const breakdownTotal = breakdown.reduce((sum, row) => sum + row.total, 0) || 1;
  const map = new Map(breakdown.map((b) => [b.category, b.total]));

  return (
    <Screen scroll keyboard padded={false}>
      <View style={styles.pad}>
        <PrimaryButton label="← 목록" variant="ghost" onPress={() => router.back()} style={styles.back} />
        <FormField
          label={isDaily ? '일상 이름' : '여행 이름'}
          placeholder={isDaily ? '예: 2026년 1월 생활비' : '예: 2027 오사카'}
          value={nameText}
          onChangeText={setNameText}
        />
        <Text style={styles.totalLabel}>
          {isDaily ? `${monthLabel} 지출` : '총 지출'} ({baseCurrency})
        </Text>
        <Text style={styles.total}>{formatAmount(totalBase, baseCurrency)}</Text>
        <Text style={styles.meta}>
          {expenses.length}건 · 환율·카드 수수료 반영
        </Text>

        <BudgetProgress
          spent={totalBase}
          budget={trip.budgetBase}
          currency={baseCurrency}
          title={isDaily ? `${monthLabel} 예산` : '예산'}
          emptyHint={
            isDaily
              ? '이 달 예산을 설정하면 소진율을 볼 수 있어요.'
              : '예산을 설정하면 소진율을 볼 수 있어요.'
          }
        />

        <FormField
          label={`${isDaily ? `${monthLabel} 예산` : '여행 예산'} (${baseCurrency})`}
          placeholder="비우면 예산 해제"
          keyboardType="decimal-pad"
          value={budgetText}
          onChangeText={setBudgetText}
          hint={isDaily ? '이 달 일상 지출 합계와 비교합니다.' : undefined}
        />
        {isDaily ? null : (
          <FormField
            label={`하루 예상 지출 (${baseCurrency})`}
            placeholder="예: 200"
            keyboardType="decimal-pad"
            value={dailyBudgetText}
            onChangeText={setDailyBudgetText}
            hint="일별 지출 막대 100% 기준. 비우면 날짜별 금액만 표시됩니다."
          />
        )}
        {budgetMessage ? <Text style={styles.budgetMsg}>{budgetMessage}</Text> : null}
        <PrimaryButton
          label={isDaily ? '이름·예산 저장' : '이름·예산·일일 기준 저장'}
          variant="ghost"
          onPress={saveLedgerSettings}
          style={styles.budgetSave}
        />

        <DailySpendChart
          points={dailyPoints}
          currency={baseCurrency}
          dailyBudgetBase={isDaily ? null : trip.dailyBudgetBase}
          showTargetHint={!isDaily}
        />

        <View style={styles.actionRow}>
          <PrimaryButton
            label="지출 추가"
            onPress={() => router.push(`/trip/${trip.id}/add`)}
            style={styles.actionFlex}
          />
          <PrimaryButton
            label={exporting ? '내보내는 중…' : 'CSV'}
            variant="ghost"
            onPress={exportCsv}
            disabled={exporting || expenses.length === 0}
            style={styles.actionFlex}
          />
        </View>

        {breakdown.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>카테고리</Text>
            {CATEGORY_ORDER.filter((c) => map.has(c)).map((cat) => {
              const amount = map.get(cat) ?? 0;
              const width = `${Math.max(8, (amount / breakdownTotal) * 100)}%`;
              return (
                <View key={cat} style={styles.barRow}>
                  <Text style={styles.barLabel}>{CATEGORY_LABELS[cat]}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: width as `${number}%` }]} />
                  </View>
                  <Text style={styles.barAmount}>{formatAmount(amount, baseCurrency, true)}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>

      {expenses.length === 0 ? (
        <View style={styles.pad}>
          <Text style={styles.empty}>
            첫 지출을 추가해 보세요. 영수증 OCR로 금액을 채울 수 있어요.
          </Text>
        </View>
      ) : (
        <>
          <Text style={[styles.pad, styles.listHint]}>탭해서 수정 · 길게 눌러 삭제</Text>
          {expenses.map((expense) => (
            <Pressable
              key={expense.id}
              onPress={() => router.push(`/trip/${trip.id}/edit/${expense.id}`)}
              onLongPress={() => removeExpense(expense)}
              style={styles.expenseRow}
            >
              {expense.receiptUri ? (
                <Image source={{ uri: expense.receiptUri }} style={styles.thumb} />
              ) : (
                <View style={styles.thumbPlaceholder}>
                  <Text>🧾</Text>
                </View>
              )}
              <View style={styles.expenseBody}>
                <Text style={styles.expenseTitle}>{expense.title}</Text>
                <Text style={styles.expenseMeta}>
                  {CATEGORY_LABELS[expense.category]} · {paymentMethodLabel(expense.paymentMethod)}
                </Text>
                <Text style={styles.expenseLocal}>
                  {formatAmount(expense.amountLocal, expense.currency)}
                </Text>
              </View>
              <View style={styles.expenseRight}>
                <Text style={styles.expenseBase}>
                  {formatAmount(expense.amountBaseWithFee, baseCurrency, true)}
                </Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20 },
  back: { alignSelf: 'flex-start', marginTop: 8, marginBottom: 8 },
  totalLabel: { marginTop: 4, color: colors.muted, fontWeight: '600' },
  total: { fontSize: 32, fontWeight: '800', color: colors.primaryDark, marginTop: 4 },
  meta: { marginTop: 4, color: colors.muted, marginBottom: 12 },
  budgetSave: { marginBottom: 8 },
  budgetMsg: { color: colors.primaryDark, marginBottom: 8, fontSize: 13 },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  actionFlex: { flex: 1 },
  section: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  sectionTitle: { fontWeight: '700', marginBottom: 12, color: colors.text },
  barRow: { marginBottom: 10 },
  barLabel: { fontSize: 13, color: colors.muted, marginBottom: 4 },
  barTrack: { height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: colors.primary, borderRadius: 4 },
  barAmount: { marginTop: 4, fontSize: 13, fontWeight: '600', color: colors.text },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 24 },
  listHint: { fontSize: 13, color: colors.muted, paddingBottom: 8 },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: '#E2E8F0' },
  thumbPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseBody: { flex: 1, marginLeft: 12 },
  expenseTitle: { fontWeight: '700', color: colors.text, fontSize: 16 },
  expenseMeta: { marginTop: 2, color: colors.muted, fontSize: 13 },
  expenseLocal: { marginTop: 4, color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  expenseRight: { alignItems: 'flex-end' },
  expenseBase: { fontWeight: '800', color: colors.text },
  loading: { padding: 20, color: colors.muted },
});