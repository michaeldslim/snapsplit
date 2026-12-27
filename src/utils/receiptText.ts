const JAPANESE =
  /[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff\u3400-\u4dbf]/;

const TOTAL_LINE =
  /合計|総計|総額|お会計|会計|税込|小計|お預り|お釣り|総合計/i;

/** 슬로건·푸터·메타 정보 (가맹점명이 아님) */
const PROMO_OR_META =
  /本日|ありがとう|ご利用|感謝|サポート|支援|領収|レシート|登録番号|消費税|お客様|イートイン|テイクアウト|税率|担当|担:|〒|http|www\.|T\d{10,}|^\d{4}[/-]\d|^\d{2}:\d{2}|^\d+点|電話|tel/i;

const LATIN_BRAND = /^[A-Za-z][A-Za-z0-9\s&.'·-]{2,}$/;

export function containsJapanese(text: string): boolean {
  return JAPANESE.test(text);
}

function isPromoOrMetaLine(line: string): boolean {
  return PROMO_OR_META.test(line) || TOTAL_LINE.test(line);
}

function scoreMerchantLine(line: string, index: number): number {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 2) return -100;
  if (isPromoOrMetaLine(trimmed)) return -100;
  if (/^[\d\s¥$€₩,円원.@×xX+\-]+$/.test(trimmed)) return -100;

  let score = 40 - index;

  if (LATIN_BRAND.test(trimmed)) score += 80;
  if (/店|支店|駅|西口|東口|空港|フード|カフェ/i.test(trimmed)) score += 50;
  if (/ドトール|スタバ|セブン|ファミリ|ローソン|マック|吉野家|すき家/i.test(trimmed)) score += 60;
  if (containsJapanese(trimmed) && trimmed.length <= 28) score += 20;
  if (trimmed.length > 40) score -= 40;

  return score;
}

/**
 * OCR 텍스트에서 지출 "내용"으로 쓸 가맹점·상호 한 줄.
 */
export function pickExpenseTitleFromOcr(ocrText: string): string | null {
  const lines = ocrText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let best: { line: string; score: number } | null = null;
  for (let index = 0; index < Math.min(lines.length, 15); index++) {
    const line = lines[index];
    const score = scoreMerchantLine(line, index);
    if (score > 0 && (!best || score > best.score)) {
      best = { line, score };
    }
  }

  return best?.line ?? null;
}

/** @deprecated use pickExpenseTitleFromOcr */
export function pickMerchantLineFromOcr(ocrText: string): string | null {
  return pickExpenseTitleFromOcr(ocrText);
}

/** 짧은 상호명만 번역 (슬로건·긴 문장 제외) */
export function shouldTranslateMerchantToKorean(line: string): boolean {
  if (!containsJapanese(line)) return false;
  if (isPromoOrMetaLine(line)) return false;
  if (line.length > 32) return false;
  if (/を|に|で|ます|です|ください|いただ/.test(line)) return false;
  return true;
}

/** 기계번역 오역·문장형 결과 거르기 */
export function isAcceptableKoreanMerchantTitle(ko: string, raw: string): boolean {
  const t = ko.trim();
  if (!t || t.length > 40) return false;
  if (/지원합니다|모두|오늘 하루|본문|번역|translation|warning/i.test(t)) return false;
  if (/습니다|ㅂ니다|였습니다/.test(t) && !/점$|매장|식당|카페/.test(t)) return false;
  if (t.length > raw.length * 2.5 && raw.length < 15) return false;
  return true;
}