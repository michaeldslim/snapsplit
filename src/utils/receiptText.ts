const JAPANESE =
  /[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff\u3400-\u4dbf]/;
const KOREAN = /[\uac00-\ud7af]/;
const KATAKANA = /[\u30a0-\u30ff]/;

const TOTAL_LINE =
  /合計|総計|総額|お会計|会計|税込|小計|お預り|お釣り|総合計/i;

/** 슬로건·인사·영수증 제목 등 상호가 아닌 문구 */
const PROMO_OR_META =
  /本日|ありがとう|ご利用|感謝|サポート|支援|領収|レシート|登録番号|消費税|お客様|イートイン|テイクアウト|税率|担当|担:|〒|http|www\.|T\d{10,}|電話|tel|領収書|明細書|いらっしゃいませ|またお越|お買い上げ|お買上|welcome|thank\s*you|receipt|invoice|order\s*#/i;

const LATIN_BRAND = /^[A-Za-z][A-Za-z0-9\s&.'·-]{2,}$/;
const STORE_SUFFIX = /店|支店|本店|駅前|西口|東口|空港|점$/;
const COMPANY_MARK = /株式会社|有限会社|\(株\)|㈱|Co\.|Inc\.|LLC|Ltd/i;
const KNOWN_BRAND =
  /ドトール|DOUTOR|スタバ|STARBUCKS|セブン|ファミリ|ローソン|LAWSON|マック|マクドナルド|吉野家|すき家|松屋|一蘭|イシュラン|ユニクロ|無印|COSTCO|코스트코|コストコ/i;

/** OCR 오인식까지 포함해 본문에서 상호를 찾는다 */
const BRAND_ALIASES: { name: string; korean: string; pattern: RegExp }[] = [
  { name: 'COSTCO', korean: '코스트코', pattern: /c[o0]s[t7]c[o0]|costco|코스트코|코스트코홀세일|コストコ/i },
  { name: 'DOUTOR', korean: '도토루', pattern: /d[o0]ut[o0ur]r?|doutor|ドト[ー\-ｰ]?ル|ド卜ール|ドト一ル/i },
  { name: 'STARBUCKS', korean: '스타벅스', pattern: /starbucks|スタバ|スターバックス/i },
  { name: 'LAWSON', korean: '로손', pattern: /lawson|ローソン/i },
  { name: '7-ELEVEN', korean: '세븐일레븐', pattern: /7[\s\-]?eleven|セブン/i },
  { name: 'FAMILYMART', korean: '패밀리마트', pattern: /family\s*mart|ファミリ/i },
];

const BRAND_LATIN_NAMES = ['COSTCO', 'DOUTOR', 'STARBUCKS', 'LAWSON', 'FAMILYMART'];
const GENERIC_HEADER = /^(wholesale|warehouse|market|store|mart|회원|멤버십)$/i;

export function containsJapanese(text: string): boolean {
  return JAPANESE.test(text);
}

export function containsKorean(text: string): boolean {
  return KOREAN.test(text);
}

function isPromoOrMetaLine(line: string): boolean {
  return PROMO_OR_META.test(line) || TOTAL_LINE.test(line);
}

function isNoiseLine(line: string): boolean {
  if (!line || line.length < 2) return true;
  if (GENERIC_HEADER.test(line.trim())) return true;
  if (isPromoOrMetaLine(line)) return true;
  if (/^[\d\s¥$€₩,円원.@×xX+\-:/]+$/.test(line)) return true;
  if (/^\d{4}[./\-年]\d{1,2}/.test(line)) return true;
  if (/^\d{1,2}:\d{2}/.test(line)) return true;
  if (/^\d+点/.test(line)) return true;
  if (/^No\.?\s*\d+/i.test(line)) return true;
  if (/@\s*\d|[×xX]\s*\d|\d+\s*個/.test(line)) return true;
  return false;
}

function looksLikeSentence(line: string): boolean {
  if (line.length > 28) return true;
  if (/を|に|で|ます|です|ください|いただ|します/.test(line)) return true;
  if (/[.!?。！？]$/.test(line)) return true;
  return false;
}

function scoreMerchantLine(line: string, index: number): number {
  if (isNoiseLine(line) || looksLikeSentence(line)) return -100;
  if (line.length > 36) return -100;

  let score = 20;
  // 상단 근처를 조금 우대하되, 맨 위 한 줄을 무조건 고르지는 않음
  if (index <= 6) score += 12 - index;

  if (KNOWN_BRAND.test(line)) score += 80;
  if (COMPANY_MARK.test(line)) score += 55;
  if (STORE_SUFFIX.test(line)) score += 40;
  if (LATIN_BRAND.test(line) && line.length <= 28) score += 50;
  if (KATAKANA.test(line) && line.length <= 24) score += 35;
  if (containsJapanese(line) && line.length <= 20) score += 18;
  if (containsKorean(line) && line.length <= 20) score += 18;

  const words = line.split(/\s+/).filter(Boolean);
  if (words.length >= 5) score -= 30;
  if (line.length <= 3) score -= 10;

  return score;
}

function findBranchLine(lines: string[], fromIndex: number): string | null {
  const start = Math.max(0, fromIndex + 1);
  const end = fromIndex < 0 ? Math.min(lines.length, 10) : Math.min(lines.length, fromIndex + 4);
  for (let i = start; i < end; i++) {
    const line = lines[i];
    if (isNoiseLine(line) || looksLikeSentence(line)) continue;
    if (line.length <= 20 && STORE_SUFFIX.test(line)) return line;
  }
  return null;
}

function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) dp[i][0] = i;
  for (let j = 0; j < cols; j++) dp[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function normalizeLatinOcr(token: string): string {
  return token
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/1/g, 'I')
    .replace(/5/g, 'S')
    .replace(/7/g, 'T');
}

function fuzzyLatinBrand(token: string): string | null {
  const compact = normalizeLatinOcr(token);
  if (compact.length < 4) return null;
  for (const brand of BRAND_LATIN_NAMES) {
    if (compact.includes(brand) || levenshtein(compact, brand) <= 2) return brand;
  }
  return null;
}

function findKnownBrand(ocrText: string): string | null {
  const compact = ocrText.replace(/\s+/g, '');
  const latinFixed = normalizeLatinOcr(ocrText);
  for (const brand of BRAND_ALIASES) {
    if (brand.pattern.test(ocrText) || brand.pattern.test(compact) || brand.pattern.test(latinFixed)) {
      return brand.name;
    }
  }

  const tokens = ocrText.split(/[\s\n]+/).filter(Boolean);
  for (const token of tokens) {
    const hit = fuzzyLatinBrand(token);
    if (hit) return hit;
  }
  const fuzzyWhole = fuzzyLatinBrand(compact);
  return fuzzyWhole;
}

export function koreanNameForBrand(brand: string): string | null {
  const hit = BRAND_ALIASES.find(
    (b) =>
      b.name === brand ||
      b.korean === brand ||
      brand.startsWith(`${b.name} `) ||
      brand.startsWith(`${b.korean} `),
  );
  return hit?.korean ?? null;
}

export type OcrLineHint = { text: string; top: number; height: number };

function pickLatinLogoLine(latinLines: OcrLineHint[]): string | null {
  const ranked = latinLines
    .map((line) => ({ ...line, text: line.text.trim() }))
    .filter((line) => /^[A-Za-z][A-Za-z0-9\s&.'-]{2,24}$/.test(line.text))
    .filter((line) => !isNoiseLine(line.text) && !looksLikeSentence(line.text))
    .sort((a, b) => b.height - a.height || a.top - b.top);

  for (const line of ranked) {
    const brand = findKnownBrand(line.text) ?? fuzzyLatinBrand(line.text);
    if (brand) return brand;
  }
  return ranked[0]?.text ?? null;
}

function pickTopLargeMerchantLine(lines: OcrLineHint[]): string | null {
  const cleaned = lines
    .map((line) => ({ ...line, text: line.text.trim() }))
    .filter((line) => line.text && !isNoiseLine(line.text) && !looksLikeSentence(line.text));
  if (cleaned.length === 0) return null;

  const maxBottom = Math.max(...cleaned.map((line) => line.top + line.height), 1);
  const hasGeometry = cleaned.some((line) => line.height > 0 || line.top > 0);
  const topBand = hasGeometry
    ? cleaned.filter((line) => line.top <= maxBottom * 0.38)
    : cleaned.slice(0, 8);
  const pool = (topBand.length > 0 ? topBand : cleaned.slice(0, 8)).filter(
    (line) => line.text.length <= 32,
  );
  if (pool.length === 0) return null;

  pool.sort((a, b) => b.height - a.height || a.top - b.top);
  const best = pool[0];
  return findKnownBrand(best.text) ?? fuzzyLatinBrand(best.text) ?? best.text;
}

/**
 * 영수증에서 슬로건이 아닌 상호·지점명을 고른다.
 */
export function pickExpenseTitleFromOcr(
  ocrText: string,
  ocrLines: OcrLineHint[] = [],
): string | null {
  const lines = ocrText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const geometryLines =
    ocrLines.length > 0
      ? ocrLines
      : lines.map((text, index) => ({ text, top: index, height: 0 }));
  const joined = geometryLines.map((l) => l.text).join('\n');
  const known =
    findKnownBrand(joined) ??
    findKnownBrand(ocrText) ??
    pickTopLargeMerchantLine(geometryLines) ??
    pickLatinLogoLine(geometryLines);

  if (known) {
    const brandOnly = findKnownBrand(known) ?? known;
    const branch = findBranchLine(lines, -1);
    return branch ? `${brandOnly} ${branch}` : brandOnly;
  }

  let best: { line: string; score: number; index: number } | null = null;
  const limit = Math.min(lines.length, 18);

  for (let index = 0; index < limit; index++) {
    const line = lines[index];
    const score = scoreMerchantLine(line, index);
    if (score > 0 && (!best || score > best.score)) {
      best = { line, score, index };
    }
  }

  if (!best) return null;

  const branch = findBranchLine(lines, best.index);
  if (branch && !best.line.includes(branch)) {
    return `${best.line} ${branch}`;
  }
  return best.line;
}

/** @deprecated use pickExpenseTitleFromOcr */
export function pickMerchantLineFromOcr(ocrText: string): string | null {
  return pickExpenseTitleFromOcr(ocrText);
}

export function merchantTranslateSource(line: string): 'ja' | 'en' | null {
  if (containsKorean(line)) return null;
  if (containsJapanese(line)) return 'ja';
  if (/[A-Za-z]{2,}/.test(line)) return 'en';
  return null;
}

/** 상호명을 한국어로 옮길지 */
export function shouldTranslateMerchantToKorean(line: string): boolean {
  if (!line.trim()) return false;
  if (containsKorean(line) && !containsJapanese(line)) return false;
  if (isPromoOrMetaLine(line) || looksLikeSentence(line)) return false;
  if (line.length > 48) return false;
  return merchantTranslateSource(line) !== null;
}

/** 기계번역 오역·문장형 결과 거르기 */
export function isAcceptableKoreanMerchantTitle(ko: string, raw: string): boolean {
  const t = ko.trim();
  if (!t || t.length > 48) return false;
  if (/지원합니다|모두|오늘 하루|본문|번역|translation|warning/i.test(t)) return false;
  if (/습니다|ㅂ니다|였습니다/.test(t) && !/점$|매장|식당|카페/.test(t)) return false;
  if (t.length > raw.length * 2.5 && raw.length < 15) return false;
  return true;
}