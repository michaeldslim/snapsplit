import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { CATEGORY_LABELS } from '@/constants/categories';
import type { Expense, Trip } from '@/types';

function csvEscape(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export async function shareTripExpensesCsv(trip: Trip, expenses: Expense[]): Promise<void> {
  const header = [
    'spent_at',
    'title',
    'category',
    'payment',
    'amount_local',
    'currency',
    'exchange_rate',
    'amount_base',
    'amount_base_with_fee',
    'note',
  ].join(',');

  const rows = expenses.map((e) =>
    [
      csvEscape(formatDate(e.spentAt)),
      csvEscape(e.title),
      csvEscape(CATEGORY_LABELS[e.category]),
      csvEscape(e.paymentMethod),
      csvEscape(e.amountLocal),
      csvEscape(e.currency),
      csvEscape(e.exchangeRate),
      csvEscape(e.amountBase),
      csvEscape(e.amountBaseWithFee),
      csvEscape(e.note ?? ''),
    ].join(','),
  );

  const safeName = trip.name.replace(/[^\w\uac00-\ud7af-]+/g, '_').slice(0, 40);
  const uri = `${FileSystem.cacheDirectory}snapsplit_${safeName}_${Date.now()}.csv`;
  const content = `\uFEFF${header}\n${rows.join('\n')}`;
  await FileSystem.writeAsStringAsync(uri, content, { encoding: FileSystem.EncodingType.UTF8 });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('이 기기에서 공유 기능을 사용할 수 없습니다.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'text/csv',
    dialogTitle: `${trip.name} 지출 내보내기`,
    UTI: 'public.comma-separated-values-text',
  });
}