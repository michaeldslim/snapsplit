import type { AppSettings, LedgerKind } from '@/types';

export function baseCurrencyForLedger(kind: LedgerKind, settings: AppSettings): string {
  return kind === 'daily' ? settings.dailyBaseCurrency : settings.tripBaseCurrency;
}