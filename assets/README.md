# SnapSplit assets

| File | 용도 |
|------|------|
| `icon.png` | iOS / 스토어 아이콘 (1024×1024 권장) |
| `adaptive-icon.png` | Android adaptive foreground |
| `splash-icon.png` | 스플래시 화면 |
| `favicon.png` | Expo Web |
| `icon.jpg` | 생성 원본 (참고용) |

`app.json`의 `expo.icon`, `splash.image`, `android.adaptiveIcon`, `web.favicon`에 연결되어 있습니다.

Android 네이티브 폴더는 `npx expo prebuild` 실행 시 루트에 `android/`가 생성됩니다.