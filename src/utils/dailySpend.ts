import type { Expense } from '@/types';

export type DailySpendPoint = {
  /** YYYY-MM-DD (기기 로컬) */
  dayKey: string;
  label: string;
  total: number;
};

export function isSameLocalMonth(iso: string, ref = new Date()): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

export function expensesInLocalMonth(expenses: Expense[], ref = new Date()): Expense[] {
  return expenses.filter((expense) => isSameLocalMonth(expense.spentAt, ref));
}

export function sumExpensesBase(expenses: Expense[]): number {
  return expenses.reduce((sum, expense) => sum + expense.amountBaseWithFee, 0);
}

export function categoryBreakdownFromExpenses(
  expenses: Expense[],
): { category: string; total: number }[] {
  const map = new Map<string, number>();
  for (const expense of expenses) {
    map.set(expense.category, (map.get(expense.category) ?? 0) + expense.amountBaseWithFee);
  }
  return [...map.entries()].map(([category, total]) => ({ category, total }));
}

export function formatLocalMonthLabel(ref = new Date()): string {
  return formatMonthLabel(ref.getFullYear(), ref.getMonth() + 1);
}

export function formatMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

export function localMonthKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function localMonthKeyFromIso(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return localMonthKeyFromDate(d);
}

export function monthStartIso(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

export function monthEndIso(year: number, month: number): string {
  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function parseMonthStart(startDate: string | null): { year: number; month: number } | null {
  if (!startDate) return null;
  const match = startDate.match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function monthLabelFromStartDate(startDate: string | null, fallback = ''): string {
  const parsed = parseMonthStart(startDate);
  return parsed ? formatMonthLabel(parsed.year, parsed.month) : fallback;
}

export function monthBoundsFromStartDate(
  startDate: string | null,
): { start: Date; end: Date } | null {
  const parsed = parseMonthStart(startDate);
  if (!parsed) return null;
  return {
    start: new Date(parsed.year, parsed.month - 1, 1),
    end: new Date(parsed.year, parsed.month, 0, 23, 59, 59, 999),
  };
}

export function isLocalDateInMonth(date: Date, startDate: string | null): boolean {
  const bounds = monthBoundsFromStartDate(startDate);
  if (!bounds) return true;
  const time = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const start = new Date(
    bounds.start.getFullYear(),
    bounds.start.getMonth(),
    bounds.start.getDate(),
  ).getTime();
  const end = new Date(bounds.end.getFullYear(), bounds.end.getMonth(), bounds.end.getDate()).getTime();
  return time >= start && time <= end;
}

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