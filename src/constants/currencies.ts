export const COMMON_CURRENCIES = ['KRW', 'JPY', 'USD', 'EUR'] as const;

/** 지출 추가 영수증 통화 칩. USD를 맨 앞에 둡니다. */
export const RECEIPT_CURRENCIES = ['USD', 'KRW', 'JPY', 'EUR'] as const;

/** 칩·안내용 한글 설명 */
export const CURRENCY_NAMES_KO: Record<string, string> = {
  KRW: '원화 (₩)',
  JPY: '일본 엔 (¥)',
  USD: '미국 달러 ($)',
  EUR: '유로 (€)',
};

export function currencyChipLabel(code: string): string {
  const name = CURRENCY_NAMES_KO[code];
  return name ? `${code} · ${name}` : code;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  KRW: '₩',
  JPY: '¥',
  USD: '$',
  EUR: '€',
  CNY: '¥',
  TWD: 'NT$',
  THB: '฿',
  VND: '₫',
};