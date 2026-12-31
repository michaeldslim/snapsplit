import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatSpentDateLabel } from '@/utils/spentDate';
import { colors } from '@/theme/colors';

type Props = {
  label: string;
  value: Date | null;
  onChange: (date: Date) => void;
  hint?: string;
  minimumDate?: Date;
  maximumDate?: Date;
};

const today = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
};

function clampDate(date: Date, minimumDate?: Date, maximumDate?: Date): Date {
  let next = date;
  if (minimumDate && next < minimumDate) next = minimumDate;
  if (maximumDate && next > maximumDate) next = maximumDate;
  return next;
}

export function DateField({ label, value, onChange, hint, minimumDate, maximumDate }: Props) {
  const maxDate = maximumDate ?? today();
  const [expanded, setExpanded] = useState(false);
  const [showAndroid, setShowAndroid] = useState(false);
  const [draft, setDraft] = useState<Date>(() =>
    clampDate(value ?? new Date(), minimumDate, maxDate),
  );

  useEffect(() => {
    if (expanded) {
      setDraft(clampDate(value ?? new Date(), minimumDate, maxDate));
    }
  }, [expanded, value, minimumDate, maxDate]);

  const openPicker = () => {
    if (Platform.OS === 'android') {
      setShowAndroid(true);
    } else {
      setExpanded(true);
    }
  };

  const onAndroidChange = (event: DateTimePickerEvent, date?: Date) => {
    setShowAndroid(false);
    if (event.type === 'dismissed') return;
    if (date) onChange(date);
  };

  const confirmIos = () => {
    onChange(draft);
    setExpanded(false);
  };

  const closeIos = () => {
    setExpanded(false);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={openPicker}
        style={[styles.input, !value && styles.inputEmpty]}
      >
        <Text style={[styles.value, !value && styles.placeholder]}>
          {value ? formatSpentDateLabel(value) : '날짜 선택 (필수)'}
        </Text>
        <Text style={styles.chevron}>{Platform.OS === 'ios' ? (expanded ? '▴' : '▾') : '📅'}</Text>
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}

      {Platform.OS === 'ios' && expanded ? (
        <View style={styles.iosPicker}>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            locale="ko-KR"
            minimumDate={minimumDate}
            maximumDate={maxDate}
            onChange={(_, date) => {
              if (date) setDraft(date);
            }}
          />
          <View style={styles.iosActions}>
            <Pressable onPress={closeIos} style={styles.iosActionBtn}>
              <Text style={styles.iosCancel}>취소</Text>
            </Pressable>
            <Pressable onPress={confirmIos} style={styles.iosActionBtn}>
              <Text style={styles.doneLabel}>확인</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {Platform.OS === 'android' && showAndroid ? (
        <DateTimePicker
          value={clampDate(value ?? new Date(), minimumDate, maxDate)}
          mode="date"
          display="calendar"
          minimumDate={minimumDate}
          maximumDate={maxDate}
          onChange={onAndroidChange}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  inputEmpty: { borderColor: colors.primary },
  value: { fontSize: 16, color: colors.text, flex: 1 },
  placeholder: { color: colors.muted, fontWeight: '500' },
  chevron: { color: colors.muted, fontSize: 14, marginLeft: 8 },
  hint: { marginTop: 4, fontSize: 12, color: colors.muted },
  iosPicker: {
    marginTop: 8,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iosActions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  iosActionBtn: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  iosCancel: { color: colors.muted, fontWeight: '600', fontSize: 16 },
  doneLabel: { color: colors.primaryDark, fontWeight: '700', fontSize: 16 },
});