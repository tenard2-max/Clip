# 에셋 · 라이선스

번들 3D 모델은 가능한 한 **CC0 / 퍼블릭 도메인 / 엔진 샘플(재배포 허용)** 만 사용합니다.

## 인물 출처 (UI에 연결됨)

### 고퀄 신규 (캐치티니핑급+)
| 출처 | URL | 비고 |
|------|-----|------|
| Mint | https://mint.gg/ | 치비·요정·애니 CC0 |
| Rocketbox | https://github.com/microsoft/Microsoft-Rocketbox | Microsoft MIT 아바타 |
| Almighty | https://almighty.you/game-characters | CC0 PBR |
| Talking Avatar | https://github.com/interviewflowai/talking-avatar | MIT 웹 아바타 |
| Hugging Face | https://huggingface.co/datasets/codepawl/rocketbox-avatars-glb | Rocketbox GLB 팩 |

### 판타지·정교 신규
| 출처 | URL | 비고 |
|------|-----|------|
| Meshy | https://www.meshy.ai/ | 데몬·소서러 리그 |
| Placebound | https://github.com/dariuszparys/placebound-figures | 보드게임풍 판타지 피겨 |
| Stuffin3D | https://stuffin3d.com/ | PBR 판타지 RPG 캐릭터 |

### 기존 출처

| 출처 | URL |
|------|-----|
| Grab3D | https://grab3d.com/ |
| Quaternius | https://quaternius.com/ |
| vibeassets | https://vibeassets.io/ |
| Vuena | https://github.com/Vuena/free-low-poly-characters-cc0 |
| Kenney | https://kenney.nl/ |
| KayKit | https://kaylousberg.itch.io/ |
| Poly Pizza | https://poly.pizza/ |
| OpenGameArt | https://opengameart.org/ |
| Cinevva | https://app.cinevva.com/ |
| Khronos | https://github.com/KhronosGroup/glTF-Sample-Models |
| three.js | https://threejs.org/ |
| model-viewer | https://modelviewer.dev/ |
| Babylon.js | https://babylonjs.com/ |
| Founden | https://github.com/founden-bot/free-rigged-game-characters |
| Papyszoo | https://github.com/Papyszoo/CC0-Public-Domain-Models |
| Polygonal Mind | https://polygonalmind.com/ |
| Quaternius CDN | (Cinevva 호스팅 팩) |
| Scitizia | https://github.com/kayquer/scitizia-pessoas-64 |

인물 카드의 **×** 로 삭제 후보를 지정할 수 있습니다(브라우저 localStorage). 확정 삭제는 채팅에서 id를 알려주면 반영합니다.

## 갑옷 / 장비

Grab3D 휴머노이드 키트 — CC0

## 환경광 (IBL)

Studio Small 08 HDRI — Poly Haven CC0  
→ https://polyhaven.com/a/studio_small_08  
로컬: `public/env/studio_small_08_1k.hdr`

## 달리기 BGM

`public/audio/runner-bgm.mp3` — user-provided.  
원본은 사용자가 넣은 `runner-bgm.mp3`(약 5.7MB, 48kHz)이고, 모바일·iOS Safari 재생을 위해 ffmpeg 로 44.1kHz · 112kbps MP3 로 다시 인코딩했다. 앞뒤의 짧은 무음은 잘랐고, 반복이 튀지 않게 아주 짧은 페이드를 넣었다. 효과음은 파일이 아니라 Web Audio 로 합성한다.

## 엔진

- Three.js (MIT) · Vite (MIT)

## RPG 모드

3인칭 이동, 추적 카메라, 원기둥·박스 충돌, 키보드/가상 입력, 의뢰 상태의 골격은
[Veilspire](https://github.com/Lunaneco/veilspire) (MIT, Lunaneco) 에서 가져왔다.

- 저장소: https://github.com/Lunaneco/veilspire
- 커밋: `4f18423d1cc718014357b4a5de1e142c4f40c41d`
- 라이선스: MIT (전문은 `THIRD_PARTY_NOTICES.md`)
- 가져온 부분: `src/util/collisionMath.js`, `src/player/ThirdPersonCamera.js`, `src/core/Input.js`, `src/player/Player.js` 의 지상 이동, `src/quests/QuestSystem.js` 의 의뢰 단계
- 넣지 않은 것: 비행·수영·주문·성·절차적 월드. 이 저장소의 골짜기 맵·슬라임·대사는 새로 작성했다.

맵의 땅·나무·바위·집은 Three.js 기본 도형이다. `public/models` 에는 환경 키트가 없고,
Kenney·Quaternius 환경 팩을 통째로 넣으면 번들이 커져서 가져오지 않았다.
캐릭터와 갑옷은 기존 CC0/퍼미시브 GLB 를 그대로 쓴다.

RPG BGM 은 달리기와 같은 `public/audio/runner-bgm.mp3` 다. 효과음은 Web Audio 합성이다.
