import { CURRENCY_SYMBOLS } from '@/constants/currencies';
import type { PaymentMethod } from '@/types';

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return '현금';
    case 'card':
      return '카드 (해외 수수료)';
    case 'card_nofee':
      return '카드 (무수수료)';
  }
}

/** 설정의 해외 수수료율을 적용하는 결제인지 */
export function usesSettingsCardFee(method: PaymentMethod): boolean {
  return method === 'card';
}

export function formatAmount(amount: number, currency: string, compact = false): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency;
  const digits = currency === 'JPY' || currency === 'KRW' ? 0 : 2;
  const formatted = amount.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (compact) {
    return `${symbol}${formatted}`;
  }
  return `${symbol}${formatted} ${currency}`;
}

export function parseAmountInput(text: string): number | null {
  const cleaned = text.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export function applyCardFee(amountBase: number, feePercent: number, paymentMethod: PaymentMethod) {
  if (!usesSettingsCardFee(paymentMethod) || feePercent <= 0) {
    return { amountWithFee: amountBase, feeAmount: 0 };
  }
  const amountWithFee = amountBase * (1 + feePercent / 100);
  return { amountWithFee, feeAmount: amountWithFee - amountBase };
}