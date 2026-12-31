export type PaymentMethod = 'cash' | 'card' | 'card_nofee';

export type ExpenseCategory =
  | 'food'
  | 'transport'
  | 'lodging'
  | 'shopping'
  | 'sightseeing'
  | 'other';

export type LedgerKind = 'trip' | 'daily';

export type Trip = {
  id: string;
  name: string;
  kind: LedgerKind;
  defaultCurrency: string;
  /** 기준 통화 기준 여행 예산 (null = 미설정) */
  budgetBase: number | null;
  /** 기준 통화 기준 하루 예상 지출 — 일별 차트 100% 눈금 */
  dailyBudgetBase: number | null;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
};

export type Expense = {
  id: string;
  tripId: string;
  title: string;
  amountLocal: number;
  currency: string;
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  exchangeRate: number;
  amountBase: number;
  cardFeePercent: number;
  amountBaseWithFee: number;
  receiptUri: string | null;
  note: string | null;
  spentAt: string;
  createdAt: string;
};

export type AppSettings = {
  /** 여행 합계·예산에 쓰는 기준 통화 */
  tripBaseCurrency: string;
  /** 일상 합계·예산에 쓰는 기준 통화 */
  dailyBaseCurrency: string;
  cardFeePercent: number;
};

export type TripSummary = Trip & {
  expenseCount: number;
  totalBase: number;
};