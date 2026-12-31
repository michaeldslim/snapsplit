import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ChipRow } from '@/components/ChipRow';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { COMMON_CURRENCIES } from '@/constants/currencies';
import { useDatabase } from '@/context/DatabaseContext';
import { createTrip } from '@/db/database';
import { parseAmountInput } from '@/utils/money';
import { colors } from '@/theme/colors';

export default function NewTripScreen() {
  const router = useRouter();
  const { bumpVersion, settings } = useDatabase();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<string>('JPY');
  const [budgetText, setBudgetText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      setError('여행 이름을 입력해 주세요.');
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
      const trip = await createTrip({ name, defaultCurrency: currency, budgetBase });
      bumpVersion();
      router.replace(`/trip/${trip.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <PrimaryButton label="닫기" variant="ghost" onPress={() => router.back()} style={styles.close} />
      <Text style={styles.title}>새 여행</Text>

      <FormField label="여행 이름" placeholder="예: 2027 오사카" value={name} onChangeText={setName} autoFocus />

      <Text style={styles.section}>주요 현지 통화</Text>
      <ChipRow
        options={COMMON_CURRENCIES.map((c) => ({ value: c, label: c }))}
        value={currency}
        onChange={setCurrency}
      />

      <FormField
        label={`예산 (선택, ${settings.tripBaseCurrency})`}
        placeholder="예: 500000"
        keyboardType="decimal-pad"
        value={budgetText}
        onChangeText={setBudgetText}
        hint="설정의 여행 기준 통화로 저장됩니다. 나중에 여행 상세에서도 수정할 수 있어요."
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton label={saving ? '만드는 중…' : '여행 만들기'} onPress={submit} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignSelf: 'flex-start', marginTop: 8, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 20 },
  section: { fontWeight: '700', marginBottom: 8, color: colors.text },
  error: { color: colors.danger, marginBottom: 12 },
});