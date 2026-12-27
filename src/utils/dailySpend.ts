import type { Expense } from '@/types';

export type DailySpendPoint = {
  /** YYYY-MM-DD (기기 로컬) */
  dayKey: string;
  label: string;
  total: number;
};

export function groupExpensesByLocalDay(expenses: Expense[]): DailySpendPoint[] {
  const map = new Map<string, number>();

  for (const expense of expenses) {
    const d = new Date(expense.spentAt);
    if (Number.isNaN(d.getTime())) continue;
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    map.set(dayKey, (map.get(dayKey) ?? 0) + expense.amountBaseWithFee);
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, total]) => {
      const [, m, day] = dayKey.split('-');
      return {
        dayKey,
        label: `${Number(m)}/${Number(day)}`,
        total,
      };
    });
}