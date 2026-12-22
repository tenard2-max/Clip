# Armory Forge

오픈소스(Three.js) 기반 **판타지 3D 갑옷 갈아입히기** 프로토타입입니다.

- 인물 **31종**, 스타일 필터: 리얼 / 로우폴리 / 시네마틱 / 블록
- 출처: Grab3D · Quaternius · vibeassets · Vuena (전부 CC0)
- 갑옷/장비 **37종** (목표 50) — Grab3D 휴머노이드 키트
- 슬롯: 투구 / 흉갑·풀플레이트 / 장갑 / 방패 / 무기
- 자세한 목록: `ASSETS.md`

## 실행

```bash
npm install
npm run dev
```

브라우저에서 표시되는 주소(기본 `http://localhost:5173`)로 접속합니다.

Windows에서는 더블클릭으로도 실행할 수 있습니다.

- `run.bat` — 첫 실행 시 `npm install` 후 개발 서버를 띄우고 브라우저를 엽니다. 같은 프로젝트의 개발 서버가 이미 있으면 그 서버를 종료한 뒤 다시 시작합니다.
- `run_picker.bat` — 캐릭터 피커(Streamlit, `http://localhost:8501`)를 실행합니다. streamlit이 없으면 자동 설치합니다.

## 조작

- 왼쪽: 인물·갑옷 슬롯 선택
- 드래그: 카메라 회전 / 스크롤: 줌
- 전신세트(고딕 플레이트 등)는 베이스 캐릭터를 가리고 세트만 표시합니다.

## Android APK

Capacitor 8이 Vite 빌드(`dist`)를 Android WebView 셸로 감쌉니다. 게임은 Three.js와 vanilla JS 그대로이고, 모델·소리·스크립트는 APK 안에 들어가 오프라인에서도 열립니다. 페이지 주소는 `https://localhost` 입니다.

필요한 것:

- JDK 17 또는 21
- Android SDK. `compileSdk` / `targetSdk` 36, build-tools 36. `ANDROID_HOME`이 `platforms/`와 `build-tools/`가 있는 SDK 루트를 가리켜야 합니다.
- minSdk **24** (Android 7.0). Capacitor 8이 이 값을 씁니다.

```bash
export ANDROID_HOME="$HOME/android-sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools"

npm install
npm run android:build
```

`android:build`는 `vite build`, `npx cap sync android`, `android/gradlew assembleDebug`를 순서대로 실행합니다. 디버그 서명 APK는 여기 있습니다.

`android/app/build/outputs/apk/debug/app-debug.apk`

폰에 사이드로드:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

앱 아이디는 `com.tenard2.armoryforge`, 표시 이름은 Armory Forge입니다. 세로와 가로를 모두 허용합니다. 상태 표시줄과 탐색 막대는 숨기고, 플레이 중에는 화면이 꺼지지 않습니다. 뒤로 가기는 캐릭터 선택 창을 닫고, 미니게임 중이면 대장간으로 돌아오며, 메인에서는 앱을 종료합니다.

`android/local.properties`, Gradle 빌드 산출물, `cap sync`가 복사한 `assets/public`은 저장소에 넣지 않습니다. SDK 경로는 각 머신에서 `cap sync`가 `local.properties`에 적습니다. 모델이 모두 들어가므로 APK 용량은 약 1GB입니다.
