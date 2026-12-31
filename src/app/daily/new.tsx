import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ChipRow } from '@/components/ChipRow';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { useDatabase } from '@/context/DatabaseContext';
import { createDailyLedger } from '@/db/database';
import { formatMonthLabel } from '@/utils/dailySpend';
import { parseAmountInput } from '@/utils/money';
import { colors } from '@/theme/colors';

const MONTHS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;

export default function NewDailyScreen() {
  const router = useRouter();
  const { bumpVersion, settings } = useDatabase();
  const now = useMemo(() => new Date(), []);
  const years = useMemo(
    () => [String(now.getFullYear() - 1), String(now.getFullYear()), String(now.getFullYear() + 1)],
    [now],
  );
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [name, setName] = useState(formatMonthLabel(now.getFullYear(), now.getMonth() + 1));
  const [nameTouched, setNameTouched] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const syncName = (nextYear: string, nextMonth: string) => {
    if (!nameTouched) {
      setName(formatMonthLabel(Number(nextYear), Number(nextMonth)));
    }
  };

  const submit = async () => {
    const yearNum = Number(year);
    const monthNum = Number(month);
    if (!name.trim()) {
      setError('일상 이름을 입력해 주세요.');
      return;
    }
    let budgetBase: number | null = null;
    if (budgetText.trim()) {
      const parsed = parseAmountInput(budgetText);
      if (parsed === null) {
        setError('예산 금액을 올바르게 입력해 주세요.');
        return;
      }
      budgetBase = parsed;
    }

    setSaving(true);
    setError(null);
    try {
      const ledger = await createDailyLedger({
        year: yearNum,
        month: monthNum,
        name,
        defaultCurrency: settings.dailyBaseCurrency,
        budgetBase,
      });
      bumpVersion();
      router.replace(`/trip/${ledger.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <PrimaryButton label="닫기" variant="ghost" onPress={() => router.back()} style={styles.close} />
      <Text style={styles.title}>새로운 일상</Text>

      <Text style={styles.section}>연도</Text>
      <ChipRow
        options={years.map((y) => ({ value: y, label: `${y}년` }))}
        value={year}
        onChange={(next) => {
          setYear(next);
          syncName(next, month);
        }}
      />

      <Text style={[styles.section, styles.sectionSpaced]}>월</Text>
      <ChipRow
        options={MONTHS.map((m) => ({ value: m, label: `${m}월` }))}
        value={month}
        onChange={(next) => {
          setMonth(next);
          syncName(year, next);
        }}
      />

      <FormField
        label="이름"
        placeholder={formatMonthLabel(Number(year), Number(month))}
        value={name}
        onChangeText={(text) => {
          setNameTouched(true);
          setName(text);
        }}
      />

      <FormField
        label={`이번 달 예산 (선택, ${settings.dailyBaseCurrency})`}
        placeholder="예: 800000"
        keyboardType="decimal-pad"
        value={budgetText}
        onChangeText={setBudgetText}
        hint="설정의 일상 기준 통화로 저장됩니다. 나중에 일상 상세에서도 수정할 수 있어요."
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label={saving ? '만드는 중…' : '일상 만들기'} onPress={submit} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignSelf: 'flex-start', marginTop: 8, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 20 },
  section: { fontWeight: '700', marginBottom: 8, color: colors.text },
  sectionSpaced: { marginTop: 16 },
  error: { color: colors.danger, marginBottom: 12 },
});
