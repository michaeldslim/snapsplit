import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ChipRow } from '@/components/ChipRow';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { COMMON_CURRENCIES } from '@/constants/currencies';
import { useDatabase } from '@/context/DatabaseContext';
import { updateSettings } from '@/db/database';
import { parseAmountInput } from '@/utils/money';
import { colors } from '@/theme/colors';

export default function SettingsScreen() {
  const { settings, refreshSettings } = useDatabase();
  const [tripBaseCurrency, setTripBaseCurrency] = useState(settings.tripBaseCurrency);
  const [dailyBaseCurrency, setDailyBaseCurrency] = useState(settings.dailyBaseCurrency);
  const [feeText, setFeeText] = useState(String(settings.cardFeePercent));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const syncFromSettings = useCallback(() => {
    setTripBaseCurrency(settings.tripBaseCurrency);
    setDailyBaseCurrency(settings.dailyBaseCurrency);
    setFeeText(String(settings.cardFeePercent));
  }, [settings]);

  useFocusEffect(
    useCallback(() => {
      syncFromSettings();
    }, [syncFromSettings]),
  );

  const save = async () => {
    const fee = parseAmountInput(feeText);
    if (fee === null || fee > 20) {
      setMessage('카드 수수료는 0~20% 사이로 입력해 주세요.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await updateSettings({ tripBaseCurrency, dailyBaseCurrency, cardFeePercent: fee });
      await refreshSettings();
      setMessage('저장되었습니다. 새 지출부터 적용됩니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll>
      <Text style={styles.title}>설정</Text>
      <Text style={styles.subtitle}>여행·일상 기준 통화와 카드 해외 수수료율을 지정합니다.</Text>

      <Text style={styles.section}>여행 기준 통화</Text>
      <Text style={styles.sectionHint}>여행 합계·예산·차트에 사용합니다.</Text>
      <ChipRow
        options={COMMON_CURRENCIES.map((c) => ({ value: c, label: c }))}
        value={tripBaseCurrency}
        onChange={setTripBaseCurrency}
      />

      <Text style={[styles.section, styles.sectionSpaced]}>일상 기준 통화</Text>
      <Text style={styles.sectionHint}>일상 탭의 합계·예산·차트에 사용합니다.</Text>
      <ChipRow
        options={COMMON_CURRENCIES.map((c) => ({ value: c, label: c }))}
        value={dailyBaseCurrency}
        onChange={setDailyBaseCurrency}
      />

      <FormField
        label="카드 해외 수수료 (%)"
        keyboardType="decimal-pad"
        value={feeText}
        onChangeText={setFeeText}
        hint="「카드 (수수료)」 결제에만 합계에 반영됩니다. 무수수료 카드는 지출 추가에서 따로 고릅니다."
      />

      {message ? <Text style={styles.message}>{message}</Text> : null}

      <PrimaryButton label={saving ? '저장 중…' : '저장'} onPress={save} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '800', color: colors.primaryDark, marginTop: 8 },
  subtitle: { marginTop: 6, marginBottom: 24, color: colors.muted, lineHeight: 20 },
  section: { fontWeight: '700', color: colors.text, marginBottom: 8 },
  sectionSpaced: { marginTop: 16 },
  sectionHint: { color: colors.muted, fontSize: 13, marginBottom: 10, lineHeight: 18 },
  message: { color: colors.primaryDark, marginBottom: 12 },
});