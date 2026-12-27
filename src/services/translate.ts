type MyMemoryResponse = {
  responseData?: { translatedText?: string };
  responseStatus?: number;
};

const LANG_PAIR: Record<string, string> = {
  ja: 'ja|ko',
  en: 'en|ko',
};

/** 일본어·영어 등을 한국어로 번역 (MyMemory, 네트워크 필요). */
export async function translateToKorean(text: string, sourceLang: 'ja' | 'en' = 'ja'): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return text;

  const langpair = LANG_PAIR[sourceLang] ?? 'ja|ko';
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed.slice(0, 450))}&langpair=${langpair}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('번역 서버에 연결하지 못했습니다.');
  }

  const data = (await response.json()) as MyMemoryResponse;
  const translated = data.responseData?.translatedText?.trim();
  if (!translated || translated.toUpperCase().includes('MYMEMORY WARNING')) {
    return text;
  }
  return translated;
}