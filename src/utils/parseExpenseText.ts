import { COMMON_CURRENCIES } from '@/constants/currencies';
import { pickExpenseTitleFromOcr } from '@/utils/receiptText';

export type ParsedExpenseFields = {
  title: string | null;
  amountLocal: number | null;
  currency: string | null;
};

/** 최종 결제 금액 줄 (매장·국가 공통 패턴) */
const TOTAL_STRONG =
  /合計|総計|総額|お会計|ご利用額|お買上額|お支払|支払金額|ご請求|請求金額|합계\s*금액?|결제\s*금액|청구\s*금액|total\s*due|amount\s*due|grand\s*total/i;
const TOTAL_WEAK = /税込計|税込合計|\btotal\b|합계|小計\s*計|subtotal/i;

/** 합계 줄이 아닐 때만 적용하는 제외 규칙 */
const EXCLUDE_LINE =
  /内消費税|消費税等|標準税率|軽減税率|対象\s*¥|対象額|@\s*\d|レシート|登録番号|T\d{10,}|\d\s*点|\d\s*個|[x×Ｘ]\s*\d|\d\s*[x×Ｘ]/i;

const CHANGE_LINE = /お釣り|お釣|釣銭|おつり|つり銭|釣り|거스름|change\b/i;
const TENDER_LINE =
  /お預り|お預かり|預かり|預り|預り金|現金お預り|現金預り|現金|tender|cash\s*received/i;

const MIN_RECEIPT_TOTAL = 10;

const CURRENCY_HINTS: { currency: string; pattern: RegExp }[] = [
  { currency: 'JPY', pattern: /¥|円|jpy/i },
  { currency: 'KRW', pattern: /₩|원|krw|won/i },
  { currency: 'USD', pattern: /\$|usd/i },
  { currency: 'EUR', pattern: /€|eur/i },
  { currency: 'CNY', pattern: /人民币|cny|rmb/i },
  { currency: 'TWD', pattern: /nt\$|twd/i },
  { currency: 'THB', pattern: /฿|thb/i },
  { currency: 'VND', pattern: /₫|vnd|đ/i },
];

function isTotalLabelLine(line: string): boolean {
  return TOTAL_STRONG.test(line) || (TOTAL_WEAK.test(line) && !/小計/.test(line));
}

function isExcludedNonTotalLine(line: string): boolean {
  if (isTotalLabelLine(line)) return false;
  if (EXCLUDE_LINE.test(line)) return true;
  if (CHANGE_LINE.test(line) || TENDER_LINE.test(line)) return true;
  return false;
}

function hasCashTenderChangeContext(lines: string[]): boolean {
  if (lines.some((line) => CHANGE_LINE.test(line) || TENDER_LINE.test(line))) return true;
  return inferTotalFromTenderChange(collectReceiptAmounts(lines)) !== null;
}

function detectCurrency(line: string, fallback: string): string {
  for (const hint of CURRENCY_HINTS) {
    if (hint.pattern.test(line)) return hint.currency;
  }
  const code = line.match(/\b([A-Z]{3})\b/);
  if (code && COMMON_CURRENCIES.includes(code[1] as (typeof COMMON_CURRENCIES)[number])) {
    return code[1];
  }
  return fallback;
}

function parseAmountToken(token: string): number | null {
  const normalized = token.replace(/[,\s]/g, '').replace(/^\./, '0.');
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

function amountsInLine(line: string): number[] {
  const symbolic = line.match(/[$¥₩€]\s*([\d,]+(?:\.\d+)?)/g);
  if (symbolic?.length) {
    return symbolic
      .map((chunk) => parseAmountToken(chunk.replace(/[$¥₩€]/g, '')))
      .filter((v): v is number => v !== null);
  }

  const matches = line.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map(parseAmountToken).filter((v): v is number => v !== null);
}

function amountAfterTotalKeyword(line: string): number | null {
  const patterns = [
    /合計[^0-9¥$₩€]*[$¥₩€]?\s*([\d,]+(?:\.\d+)?)/i,
    /総計[^0-9¥$₩€]*[$¥₩€]?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:합계|결제\s*금액|청구\s*금액)[^0-9₩¥$€]*[$¥₩€]?\s*([\d,]+(?:\.\d+)?)/i,
    /(?:total|amount\s*due|grand\s*total)[^0-9$¥₩€]*[$¥₩€]?\s*([\d,]+(?:\.\d+)?)/i,
  ];
  for (const pattern of patterns) {
    const m = line.match(pattern);
    if (m?.[1]) {
      const v = parseAmountToken(m[1]);
      if (v !== null) return v;
    }
  }
  const amounts = amountsInLine(line).filter((n) => n >= MIN_RECEIPT_TOTAL);
  return amounts.length > 0 ? amounts[amounts.length - 1] : null;
}

function readAmountOnNextLine(lines: string[], index: number): number | null {
  const next = lines[index + 1]?.trim();
  if (!next || isExcludedNonTotalLine(next)) return null;
  if (!/[$¥₩€]|円|원/.test(next)) return null;
  const amts = amountsInLine(next).filter((n) => n >= MIN_RECEIPT_TOTAL);
  return amts.length > 0 ? amts[amts.length - 1] : null;
}

function pickTotalFromLines(
  lines: string[],
  defaultCurrency: string,
): { amount: number | null; currency: string; totalLineIndex: number; fromLabeledTotal: boolean } {
  const fallback = defaultCurrency.toUpperCase();

  const tryLine = (line: string, index: number, strongOnly: boolean) => {
    const strong = TOTAL_STRONG.test(line);
    const weak = TOTAL_WEAK.test(line) && !/小計/.test(line);
    if (strongOnly && !strong) return null;
    if (!strong && !weak) return null;

    let amount =
      amountAfterTotalKeyword(line) ??
      (() => {
        const a = amountsInLine(line).filter((n) => n >= MIN_RECEIPT_TOTAL);
        return a.length > 0 ? a[a.length - 1] : null;
      })();
    if (amount === null) amount = readAmountOnNextLine(lines, index);
    if (amount === null || amount < MIN_RECEIPT_TOTAL) return null;

    const currencyLine = readAmountOnNextLine(lines, index) !== null ? (lines[index + 1] ?? line) : line;
    return {
      amount,
      currency: detectCurrency(currencyLine, fallback),
      totalLineIndex: index,
      fromLabeledTotal: true,
    };
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (isExcludedNonTotalLine(line) && !isTotalLabelLine(line)) continue;
    const hit = tryLine(line, index, true);
    if (hit) return hit;
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (isExcludedNonTotalLine(line) && !isTotalLabelLine(line)) continue;
    const hit = tryLine(line, index, false);
    if (hit) return hit;
  }

  return { amount: null, currency: fallback, totalLineIndex: -1, fromLabeledTotal: false };
}

function moneyAmountsOnLine(line: string): number[] {
  if (!/[$¥₩€]|円|원/.test(line)) return [];
  return amountsInLine(line).filter((n) => n >= MIN_RECEIPT_TOTAL);
}

function collectReceiptAmounts(lines: string[]): number[] {
  const out: number[] = [];
  for (const line of lines) {
    if (/@\s*\d/.test(line)) continue;
    if (/内消費税|標準税率|対象/.test(line)) continue;
    out.push(...moneyAmountsOnLine(line));
  }
  return out;
}

/** 현금 결제 영수증: 받은 돈 − 합계 = 거스름 (도토르류) */
function inferTotalFromTenderChange(amounts: number[]): number | null {
  const unique = [...new Set(amounts)];
  for (const change of unique) {
    if (change > 50_000) continue;
    for (const total of unique) {
      if (total >= change) continue;
      for (const tender of unique) {
        if (change < total && total < tender && tender - total === change) {
          return total;
        }
      }
    }
  }
  return null;
}

function fallbackTotalAmount(lines: string[]): number | null {
  const candidates: number[] = [];
  for (const line of lines) {
    if (isExcludedNonTotalLine(line)) continue;
    candidates.push(...moneyAmountsOnLine(line));
  }
  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}

/** 받은 돈(큰 액수)을 합계로 오인한 경우 보정 */
function correctCashTenderConfusion(
  amount: number | null,
  lines: string[],
  allAmounts: number[],
): number | null {
  if (amount === null) return null;

  const fromTriple = inferTotalFromTenderChange(allAmounts);
  if (fromTriple !== null) return fromTriple;

  const cashContext = hasCashTenderChangeContext(lines);
  if (!cashContext) return amount;

  const sorted = [...new Set(allAmounts.filter((a) => a >= MIN_RECEIPT_TOTAL))].sort((a, b) => b - a);
  if (sorted.length < 2 || sorted[0] !== amount) return amount;

  const nextLower = sorted[1];
  const diff = amount - nextLower;
  if (nextLower < 100 || diff <= 0 || diff > 20_000) return amount;

  const looksLikeThousandYenBill = amount >= 1_000 && amount % 1_000 === 0;
  if (!looksLikeThousandYenBill) return amount;

  if (allAmounts.includes(diff) || lines.some((l) => TENDER_LINE.test(l) || CHANGE_LINE.test(l))) {
    return nextLower;
  }

  return amount;
}

function resolveReceiptAmount(
  lines: string[],
  defaultCurrency: string,
): { amount: number | null; currency: string } {
  const fallback = defaultCurrency.toUpperCase();
  const allAmounts = collectReceiptAmounts(lines);

  const fromTriple = inferTotalFromTenderChange(allAmounts);
  if (fromTriple !== null) {
    return { amount: fromTriple, currency: fallback };
  }

  const picked = pickTotalFromLines(lines, defaultCurrency);
  let amount = picked.amount;
  let currency = picked.currency;

  if (amount === null) {
    amount = fallbackTotalAmount(lines);
    currency = fallback;
  }

  amount = correctCashTenderConfusion(amount, lines, allAmounts);
  return { amount, currency };
}

/**
 * 영수증·음성 텍스트에서 가맹점명·금액·통화 추출 (규칙 기반).
 */
export function parseExpenseFromText(rawText: string, defaultCurrency: string): ParsedExpenseFields {
  const text = rawText.replace(/\r/g, '').trim();
  if (!text) {
    return { title: null, amountLocal: null, currency: null };
  }

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const { amount: bestAmount, currency: bestCurrency } = resolveReceiptAmount(lines, defaultCurrency);

  const title = pickExpenseTitleFromOcr(text);

  return {
    title,
    amountLocal: bestAmount,
    currency: bestCurrency,
  };
}