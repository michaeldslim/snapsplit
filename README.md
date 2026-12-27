# SnapSplit

해외여행 영수증·지출을 사진/음성으로 빠르게 기록하고, 환율·수수료를 반영해 동행과 정산하는 Expo 앱입니다.

## 폴더 구조

```
snapsplit/
├── assets/          # 아이콘, 스플래시, 이미지
├── src/
│   └── app/         # Expo Router 화면
├── dist/            # 웹/빌드 산출물 (gitignore)
└── android/         # `npx expo prebuild` 후 생성
```

## 요구 사항

- **Expo SDK 57** (`expo ~57`, React Native 0.86, React 19.2)
- Node 22.13+ 권장

## 실행

```bash
npm install
npx expo start
```

## 현재 구현 (로컬 MVP)

- 여행 생성 / 목록 / 삭제(길게 누르기), **예산**(기준 통화)
- 지출 수동 입력, 영수증 사진, **OCR 자동 채우기**(ML Kit + 규칙 파서)
- **일별 지출 차트**, **카테고리** 요약
- **CSV 내보내기** (`expo-sharing`)
- Frankfurter 환율 API + 기록 시점 환율 저장
- 설정: 기준 통화, 카드 해외 수수료 %
- SQLite 로컬 저장 (`expo-sqlite`)

OCR은 네이티브 모듈(`@react-native-ml-kit/text-recognition`)이므로 **Expo Go 대신** `npx expo run:ios` / `run:android` 개발 빌드를 권장합니다.

**미구현 (추후):** STT, PDF, 백엔드, 동행·정산

### First-time Android setup

If the `android/` folder is missing or you changed icons/splash assets:

```bash
npx expo prebuild --platform android --clean
npx expo run:android
```

## EAS Build

```bash
eas build --platform android --profile production
eas build --platform ios --profile production
eas build --platform all --profile production
```

### OTA Update (JS-only changes)

```bash
eas update --channel production --message "Fix bug / update description"
```

`runtimeVersion` in `app.json` and EAS Update channels are used for JS-only updates. A new native build is required after native changes (icons, permissions, new native modules).
