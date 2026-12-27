import TextRecognition, {
  TextRecognitionScript,
} from '@react-native-ml-kit/text-recognition';

function scriptForCurrency(currency: string): TextRecognitionScript | undefined {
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

export async function recognizeReceiptText(
  imageUri: string,
  defaultCurrency: string,
): Promise<string> {
  const script = scriptForCurrency(defaultCurrency);
  try {
    const result = script
      ? await TextRecognition.recognize(imageUri, script)
      : await TextRecognition.recognize(imageUri);
    return result.text?.trim() ?? '';
  } catch (firstError) {
    try {
      const fallback = await TextRecognition.recognize(imageUri);
      const text = fallback.text?.trim() ?? '';
      if (text) return text;
    } catch {
      // fall through
    }
    throw new Error(
      firstError instanceof Error
        ? firstError.message
        : '영수증 인식에 실패했습니다. 개발 빌드(npx expo run:ios / android)에서 사용해 주세요.',
    );
  }
}