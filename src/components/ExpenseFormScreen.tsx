import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { ChipRow } from '@/components/ChipRow';
import { DateField } from '@/components/DateField';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ReceiptImageModal } from '@/components/ReceiptImageModal';
import { Screen } from '@/components/Screen';
import { CATEGORY_LABELS, CATEGORY_ORDER, classifyExpense } from '@/constants/categories';
import { CURRENCY_NAMES_KO, RECEIPT_CURRENCIES, currencyChipLabel } from '@/constants/currencies';
import { useDatabase } from '@/context/DatabaseContext';
import {
  createExpense,
  getExpense,
  getTrip,
  persistReceiptImage,
  updateExpense,
} from '@/db/database';
import { fetchExchangeRate } from '@/services/exchangeRates';
import { recognizeReceiptText } from '@/services/receiptOcr';
import { translateToKorean } from '@/services/translate';
import {
  isAcceptableKoreanMerchantTitle,
  koreanNameForBrand,
  merchantTranslateSource,
  pickExpenseTitleFromOcr,
  shouldTranslateMerchantToKorean,
} from '@/utils/receiptText';
import type { ExpenseCategory, LedgerKind, PaymentMethod } from '@/types';
import {
  isLocalDateInMonth,
  monthBoundsFromStartDate,
  monthLabelFromStartDate,
} from '@/utils/dailySpend';
import { baseCurrencyForLedger } from '@/utils/ledgerCurrency';
import { parseExpenseFromText } from '@/utils/parseExpenseText';
import {
  applyCardFee,
  formatAmount,
  parseAmountInput,
  usesSettingsCardFee,
} from '@/utils/money';
import { localDateToSpentAt, spentAtToLocalDate } from '@/utils/spentDate';
import { colors } from '@/theme/colors';

type Props = {
  tripId: string;
  expenseId?: string;
};

export function ExpenseFormScreen({ tripId, expenseId }: Props) {
  const router = useRouter();
  const { settings, bumpVersion } = useDatabase();
  const isEdit = Boolean(expenseId);

  const [loadingExpense, setLoadingExpense] = useState(isEdit);
  const [ledgerKind, setLedgerKind] = useState<LedgerKind>('trip');
  const [ledgerStartDate, setLedgerStartDate] = useState<string | null>(null);
  const baseCurrency = baseCurrencyForLedger(ledgerKind, settings);
  const monthBounds = monthBoundsFromStartDate(ledgerKind === 'daily' ? ledgerStartDate : null);
  const dailyMaxDate = useMemo(() => {
    if (!monthBounds) return undefined;
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    if (monthBounds.start.getTime() > now.getTime()) return monthBounds.end;
    return monthBounds.end.getTime() < now.getTime() ? monthBounds.end : now;
  }, [ledgerKind, ledgerStartDate]);
  const [spentDate, setSpentDate] = useState<Date | null>(null);
  const [savedReceiptUri, setSavedReceiptUri] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState(settings.tripBaseCurrency);
  const [category, setCategory] = useState<ExpenseCategory>('other');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card_nofee');
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rate, setRate] = useState<number | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [loadingRate, setLoadingRate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tripId) return;
    void getTrip(tripId).then((trip) => {
      if (!trip) return;
      setLedgerKind(trip.kind);
      setLedgerStartDate(trip.startDate);
      if (!isEdit) {
        setCurrency(baseCurrencyForLedger(trip.kind, settings));
      }
    });
  }, [tripId, isEdit, settings.tripBaseCurrency, settings.dailyBaseCurrency]);

  useEffect(() => {
    if (!isEdit || !expenseId) return;
    let cancelled = false;
    (async () => {
      setLoadingExpense(true);
      setError(null);
      try {
        const expense = await getExpense(expenseId);
        if (cancelled) return;
        if (!expense || expense.tripId !== tripId) {
          setError('지출을 찾을 수 없습니다.');
          return;
        }
        setTitle(expense.title);
        setNote(expense.note ?? '');
        setAmountText(String(expense.amountLocal));
        setCurrency(expense.currency);
        setCategory(expense.category);
        setPaymentMethod(expense.paymentMethod);
        setReceiptPreview(expense.receiptUri);
        setSavedReceiptUri(expense.receiptUri);
        setSpentDate(spentAtToLocalDate(expense.spentAt));
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : '불러오기 실패');
        }
      } finally {
        if (!cancelled) setLoadingExpense(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, expenseId, tripId]);

  useEffect(() => {
    if (isEdit) return;
    const next = classifyExpense(title, note);
    setCategory(next);
  }, [title, note, isEdit]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingRate(true);
      setRateError(null);
      try {
        const r = await fetchExchangeRate(currency, baseCurrency);
        if (!cancelled) setRate(r);
      } catch (e) {
        if (!cancelled) {
          setRate(null);
          setRateError(e instanceof Error ? e.message : '환율 오류');
        }
      } finally {
        if (!cancelled) setLoadingRate(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currency, baseCurrency]);

  const ocrCurrencyHint = currency || baseCurrency;

  const preview = useMemo(() => {
    const amountLocal = parseAmountInput(amountText);
    if (amountLocal === null || rate === null) return null;
    const amountBase = amountLocal * rate;
    const { amountWithFee } = applyCardFee(amountBase, settings.cardFeePercent, paymentMethod);
    return { amountLocal, amountBase, amountWithFee };
  }, [amountText, rate, paymentMethod, settings.cardFeePercent]);

  const runOcr = useCallback(async (uri: string, currencyHint: string) => {
    setOcrLoading(true);
    setOcrStatus(null);
    setError(null);
    try {
      const ocr = await recognizeReceiptText(uri, currencyHint);
      const text = ocr.text;
      if (!text) {
        setOcrStatus('텍스트를 찾지 못했습니다. 직접 입력해 주세요.');
        return;
      }
      const parsed = parseExpenseFromText(text, currencyHint);
      const rawTitle = pickExpenseTitleFromOcr(text, ocr.lines.length > 0 ? ocr.lines : ocr.latinLines) ?? parsed.title;
      let translated = false;

      if (rawTitle) {
        const localKo = koreanNameForBrand(rawTitle);
        if (localKo) {
          const branch = rawTitle.replace(/^[A-Z0-9\-]+\s*/, '').trim();
          setTitle(branch && branch !== rawTitle ? `${localKo} ${branch}` : localKo);
          setNote((prev) => (prev.trim() ? prev : `영수증 상호 원문: ${rawTitle}`));
          translated = true;
        } else {
          const source = merchantTranslateSource(rawTitle);
          if (shouldTranslateMerchantToKorean(rawTitle) && source) {
            try {
              const koTitle = await translateToKorean(rawTitle, source);
              if (isAcceptableKoreanMerchantTitle(koTitle, rawTitle)) {
                setTitle(koTitle);
                setNote((prev) =>
                  prev.trim() ? prev : `영수증 상호 원문: ${rawTitle}`,
                );
                translated = true;
              } else {
                setTitle(rawTitle);
                setNote((prev) => (prev.trim() ? prev : `가맹점 자동 인식: ${rawTitle}`));
              }
            } catch {
              setTitle(rawTitle);
              setNote((prev) => (prev.trim() ? prev : `가맹점 자동 인식: ${rawTitle}`));
            }
          } else {
            setTitle(rawTitle);
          }
        }
      }

      if (parsed.amountLocal != null) setAmountText(String(parsed.amountLocal));
      if (parsed.currency) setCurrency(parsed.currency);

      const detected = parsed.currency ?? currencyHint;
      const currencyHintKo = CURRENCY_NAMES_KO[detected] ?? detected;

      const titleNote = rawTitle
        ? translated
          ? ' 내용은 한국어 상호로 채웠습니다.'
          : ` 내용: ${rawTitle}.`
        : ' 상호명은 찾지 못했습니다. 내용을 직접 입력해 주세요.';

      setOcrStatus(
        parsed.amountLocal != null
          ? `금액·${detected}(${currencyHintKo})을 채웠습니다.${titleNote} 지출 날짜는 캘린더에서 선택해 주세요.`
          : `일부만 인식됐습니다. 통화는 ${detected}(${currencyHintKo})로 두었어요.${titleNote}`,
      );
    } catch (e) {
      setOcrStatus(e instanceof Error ? e.message : '스캔 실패');
    } finally {
      setOcrLoading(false);
    }
  }, []);

  const onReceiptSelected = async (uri: string) => {
    setReceiptPreview(uri);
    await runOcr(uri, ocrCurrencyHint);
  };

  const pickReceipt = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('사진 접근 권한이 필요합니다.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      await onReceiptSelected(result.assets[0].uri);
    }
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('카메라 권한이 필요합니다.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!result.canceled && result.assets[0]) {
      await onReceiptSelected(result.assets[0].uri);
    }
  };

  const resolveReceiptUriOnSave = async (): Promise<string | null> => {
    if (!receiptPreview) return null;
    if (savedReceiptUri && receiptPreview === savedReceiptUri) {
      return savedReceiptUri;
    }
    return persistReceiptImage(receiptPreview);
  };

  const submit = async () => {
    const amountLocal = parseAmountInput(amountText);
    if (!title.trim()) {
      setError('내용을 입력해 주세요.');
      return;
    }
    if (amountLocal === null) {
      setError('금액을 올바르게 입력해 주세요.');
      return;
    }
    if (rate === null) {
      setError(rateError ?? '환율을 불러오지 못했습니다.');
      return;
    }
    if (!spentDate) {
      setError('지출 날짜를 선택해 주세요.');
      return;
    }
    if (ledgerKind === 'daily' && !isLocalDateInMonth(spentDate, ledgerStartDate)) {
      setError(
        `${monthLabelFromStartDate(ledgerStartDate, '이 달')} 안의 날짜를 선택해 주세요.`,
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const receiptUri = await resolveReceiptUriOnSave();
      const amountBase = amountLocal * rate;
      const { amountWithFee } = applyCardFee(amountBase, settings.cardFeePercent, paymentMethod);
      const payload = {
        title,
        amountLocal,
        currency,
        category,
        paymentMethod,
        exchangeRate: rate,
        amountBase,
        cardFeePercent: usesSettingsCardFee(paymentMethod) ? settings.cardFeePercent : 0,
        amountBaseWithFee: amountWithFee,
        receiptUri,
        note,
        spentAt: localDateToSpentAt(spentDate),
      };

      if (isEdit && expenseId) {
        await updateExpense(expenseId, payload);
      } else {
        await createExpense({ tripId, ...payload });
      }
      bumpVersion();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  if (loadingExpense) {
    return (
      <Screen>
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>지출 불러오는 중…</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard>
      <PrimaryButton label="닫기" variant="ghost" onPress={() => router.back()} style={styles.close} />
      <Text style={styles.title}>{isEdit ? '지출 편집' : '지출 추가'}</Text>
      <Text style={styles.hint}>
        영수증 통화 기본값: {baseCurrency}
        {CURRENCY_NAMES_KO[baseCurrency] ? ` (${CURRENCY_NAMES_KO[baseCurrency]})` : ''}
        {` · 설정의 ${ledgerKind === 'daily' ? '일상' : '여행'} 기준 통화`}
      </Text>

      <View style={styles.receiptRow}>
        <PrimaryButton label="사진 촬영" variant="ghost" onPress={takePhoto} style={styles.receiptBtn} />
        <PrimaryButton label="앨범" variant="ghost" onPress={pickReceipt} style={styles.receiptBtn} />
      </View>
      {receiptPreview ? (
        <Pressable
          onPress={() => setReceiptModalOpen(true)}
          accessibilityRole="imagebutton"
          accessibilityLabel="영수증 전체 보기"
        >
          <Image source={{ uri: receiptPreview }} style={styles.preview} />
          <Text style={styles.previewHint}>탭하면 전체 영수증을 봅니다</Text>
        </Pressable>
      ) : null}
      <ReceiptImageModal
        uri={receiptPreview}
        visible={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
      />

      {ocrLoading ? (
        <View style={styles.ocrRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.ocrText}>영수증 읽는 중… 상호명을 한국어로 옮기는 중</Text>
        </View>
      ) : null}
      {receiptPreview && !ocrLoading ? (
        <PrimaryButton
          label="다시 스캔"
          variant="ghost"
          onPress={() => runOcr(receiptPreview, ocrCurrencyHint)}
          style={styles.rescan}
        />
      ) : null}
      {ocrStatus ? <Text style={styles.ocrStatus}>{ocrStatus}</Text> : null}

      <FormField
        label="내용"
        placeholder="예: 이치란 라멘"
        value={title}
        onChangeText={setTitle}
        hint="영수증에서 상호명을 읽어 한국어로 채웁니다. 메모에 원문이 남습니다."
      />

      <DateField
        label="지출 날짜"
        value={spentDate}
        onChange={setSpentDate}
        minimumDate={monthBounds?.start}
        maximumDate={dailyMaxDate}
        hint={
          ledgerKind === 'daily' && ledgerStartDate
            ? `${monthLabelFromStartDate(ledgerStartDate)} 안에서 선택하세요.`
            : '기본은 비어 있습니다. 탭해서 캘린더로 선택하세요.'
        }
      />

      <Text style={styles.section}>영수증 통화 (어떤 돈으로 냈는지)</Text>
      <Text style={styles.sectionHint}>
        일본 ¥ 표시 → JPY · {ledgerKind === 'daily' ? '일상' : '여행'} 기준 통화({baseCurrency})와 다를 수 있습니다.
      </Text>
      <ChipRow
        options={RECEIPT_CURRENCIES.map((c) => ({ value: c, label: currencyChipLabel(c) }))}
        value={currency}
        onChange={setCurrency}
      />
      <Text style={styles.currencySelected}>선택됨: {currencyChipLabel(currency)}</Text>

      <FormField
        label={`금액 (${currency} — 영수증 숫자 그대로)`}
        keyboardType="decimal-pad"
        placeholder={currency === 'JPY' ? '1200' : '10000'}
        value={amountText}
        onChangeText={setAmountText}
        hint="원화가 아닙니다. 영수증에 적힌 금액·통화를 그대로 입력하세요."
      />

      <Text style={styles.section}>결제</Text>
      <ChipRow
        options={[
          { value: 'card_nofee', label: '카드 (무수수료)' },
          { value: 'card', label: '카드 (수수료)' },
          { value: 'cash', label: '현금' },
        ]}
        value={paymentMethod}
        onChange={setPaymentMethod}
      />

      <Text style={styles.section}>카테고리</Text>
      <ChipRow
        options={CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
        value={category}
        onChange={setCategory}
      />

      <FormField label="메모 (선택)" value={note} onChangeText={setNote} />

      <View style={styles.fxBox}>
        <Text style={styles.fxTitle}>환율 스냅샷</Text>
        <Text style={styles.fxMuted}>
          {isEdit ? '저장 시 현재 환율로 다시 계산됩니다.' : '저장 시점 환율이 기록됩니다.'}
        </Text>
        {loadingRate ? (
          <Text style={styles.fxMuted}>불러오는 중…</Text>
        ) : rate ? (
          <Text style={styles.fxBody}>
            1 {currency} = {rate.toFixed(4)} {baseCurrency}
          </Text>
        ) : (
          <Text style={styles.fxError}>{rateError}</Text>
        )}
        {preview ? (
          <Text style={styles.fxPreview}>
            예상 합계 {formatAmount(preview.amountWithFee, baseCurrency)}
            {usesSettingsCardFee(paymentMethod) && settings.cardFeePercent > 0
              ? ` (해외 수수료 ${settings.cardFeePercent}% 포함)`
              : ''}
          </Text>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        label={saving ? '저장 중…' : isEdit ? '변경 저장' : '저장'}
        onPress={submit}
        disabled={saving}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignSelf: 'flex-start', marginTop: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 4 },
  hint: { color: colors.muted, marginBottom: 16 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 20 },
  loadingText: { color: colors.muted },
  receiptRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  receiptBtn: { flex: 1 },
  preview: { width: '100%', height: 160, borderRadius: 12, marginBottom: 4 },
  previewHint: { color: colors.muted, fontSize: 12, marginBottom: 12 },
  ocrRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  ocrText: { color: colors.muted },
  rescan: { marginBottom: 8 },
  ocrStatus: { color: colors.primaryDark, fontSize: 13, marginBottom: 12, lineHeight: 18 },
  section: { fontWeight: '700', color: colors.text, marginBottom: 4, marginTop: 8 },
  sectionHint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  currencySelected: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primaryDark,
    marginBottom: 12,
  },
  fxBox: {
    marginTop: 8,
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fxTitle: { fontWeight: '700', color: colors.text },
  fxBody: { marginTop: 6, color: colors.primaryDark, fontWeight: '600' },
  fxMuted: { marginTop: 6, color: colors.muted, fontSize: 13 },
  fxError: { marginTop: 6, color: colors.danger },
  fxPreview: { marginTop: 10, fontSize: 16, fontWeight: '800', color: colors.text },
  error: { color: colors.danger, marginBottom: 12 },
});