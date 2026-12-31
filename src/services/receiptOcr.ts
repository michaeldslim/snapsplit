import TextRecognition, {
  TextRecognitionScript,
  type TextRecognitionResult,
} from '@react-native-ml-kit/text-recognition';

export type OcrLine = {
  text: string;
  top: number;
  height: number;
};

export type ReceiptOcrResult = {
  text: string;
  latinText: string;
  latinLines: OcrLine[];
  lines: OcrLine[];
};

function scriptForCurrency(currency: string): TextRecognitionScript {
  switch (currency.toUpperCase()) {
    case 'JPY':
      return TextRecognitionScript.JAPANESE;
    case 'KRW':
      return TextRecognitionScript.KOREAN;
    case 'CNY':
      return TextRecognitionScript.CHINESE;
    default:
      return TextRecognitionScript.LATIN;
  }
}

function scriptsForReceipt(currency: string): TextRecognitionScript[] {
  const scripts: TextRecognitionScript[] = [
    TextRecognitionScript.LATIN,
    TextRecognitionScript.KOREAN,
  ];
  const primary = scriptForCurrency(currency);
  if (!scripts.includes(primary)) scripts.push(primary);
  return scripts;
}

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, '').toLowerCase();
}

function linesFromResult(result: TextRecognitionResult): OcrLine[] {
  const lines: OcrLine[] = [];
  for (const block of result.blocks ?? []) {
    for (const line of block.lines ?? []) {
      const text = line.text?.trim();
      if (!text) continue;
      lines.push({
        text,
        top: line.frame?.top ?? block.frame?.top ?? 0,
        height: line.frame?.height ?? block.frame?.height ?? 0,
      });
    }
  }
  if (lines.length === 0 && result.text?.trim()) {
    for (const text of result.text.split('\n')) {
      const trimmed = text.trim();
      if (trimmed) lines.push({ text: trimmed, top: 0, height: 0 });
    }
  }
  return lines;
}

function mergeLines(groups: OcrLine[][]): OcrLine[] {
  const merged: OcrLine[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    for (const line of group) {
      const key = normalizeLine(line.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(line);
    }
  }
  return merged;
}

function mergeOcrTexts(parts: string[]): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    for (const line of part.split('\n')) {
      const trimmed = line.trim();
      const key = normalizeLine(trimmed);
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      lines.push(trimmed);
    }
  }
  return lines.join('\n');
}

async function recognizeWithScript(
  imageUri: string,
  script: TextRecognitionScript,
): Promise<TextRecognitionResult> {
  return TextRecognition.recognize(imageUri, script);
}

export async function recognizeReceiptText(
  imageUri: string,
  defaultCurrency: string,
): Promise<ReceiptOcrResult> {
  const scripts = scriptsForReceipt(defaultCurrency);
  const texts: string[] = [];
  const lineGroups: OcrLine[][] = [];
  let latinText = '';
  let latinLines: OcrLine[] = [];
  let firstError: unknown;

  for (const script of scripts) {
    try {
      const result = await recognizeWithScript(imageUri, script);
      const text = result.text?.trim() ?? '';
      const lines = linesFromResult(result);
      if (text) texts.push(text);
      if (lines.length > 0) lineGroups.push(lines);
      if (script === TextRecognitionScript.LATIN) {
        latinText = text;
        latinLines = lines;
      }
    } catch (error) {
      firstError = firstError ?? error;
    }
  }

  const text = mergeOcrTexts(texts);
  const lines = mergeLines(lineGroups);
  if (text) {
    return { text, latinText, latinLines, lines };
  }

  try {
    const fallback = await TextRecognition.recognize(imageUri);
    const fallbackText = fallback.text?.trim() ?? '';
    if (fallbackText) {
      const fallbackLines = linesFromResult(fallback);
      return {
        text: fallbackText,
        latinText: fallbackText,
        latinLines: fallbackLines,
        lines: fallbackLines,
      };
    }
  } catch {
    // fall through
  }

  throw new Error(
    firstError instanceof Error
      ? firstError.message
      : '영수증 인식에 실패했습니다. 개발 빌드(npx expo run:ios / android)에서 사용해 주세요.',
  );
}
