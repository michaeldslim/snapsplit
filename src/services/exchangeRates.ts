const cache = new Map<string, { rate: number; fetchedAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 60;

type FrankfurterResponse = {
  amount: number;
  base: string;
  date: string;
  rates: Record<string, number>;
};

export async function fetchExchangeRate(from: string, to: string): Promise<number> {
  const fromCode = from.toUpperCase();
  const toCode = to.toUpperCase();
  if (fromCode === toCode) return 1;

  const key = `${fromCode}_${toCode}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) {
    return hit.rate;
  }

  const url = `https://api.frankfurter.app/latest?from=${fromCode}&to=${toCode}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('환율을 가져오지 못했습니다. 네트워크를 확인해 주세요.');
  }
  const data = (await response.json()) as FrankfurterResponse;
  const rate = data.rates[toCode];
  if (!rate) {
    throw new Error(`${fromCode}→${toCode} 환율을 지원하지 않습니다.`);
  }
  cache.set(key, { rate, fetchedAt: Date.now() });
  return rate;
}