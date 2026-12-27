import { formatAmount } from '@/utils/money';

export type DailyChartScale = {
  /** 막대 100% = 이 금액 (설정의 하루 예상) */
  scaleMax: number;
  caption: string;
};

export function computeDailyChartScale(
  currency: string,
  dailyBudgetBase: number,
): DailyChartScale {
  return {
    scaleMax: dailyBudgetBase,
    caption: `막대 끝(100%) = 하루 예상 ${formatAmount(dailyBudgetBase, currency, true)} · 이 여행 기준`,
  };
}