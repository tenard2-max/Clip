# Grokbot 바통 인수인계 — Armory Forge / Clip

작성: 2026-12-12 · 브랜치 `main` · 원격 https://github.com/tenard2-max/Clip

## 한 줄 요약

Vite + vanilla JS + Three.js 판타지 **갑옷 갈아입히기** 앱. 달리기 게임은 `main`에 push됨. **고퀄 캐릭터 100선 선택 피커**는 `tools/character_picker/` (Streamlit).

## 지금 당장 할 일 (우선)

1. **미커밋 변경 확인·커밋·push** (사용자 요청 시에만)
   - 수정: `src/catalog.js`, `src/main.js`, `src/style.css`
   - 신규: `src/runnerGame.js`
2. 브라우저(`npm run dev` → 보통 `http://localhost:5173`)에서 달리기 플로우 스모크 테스트
3. 애니 없는 GLB를 골라도 게임이 깨지지 않는지 / 점프·충돌 감각 조정

## 달리기 게임 (방금 완성)

### 플로우
1. 패널 **「달리기 게임」** → 모달에서 `runnableCharacters()` 목록 선택
2. 포지 아바타 숨김 → `RunnerGame.start(character)`
3. 조작: ←→/A·D 레인, Space/↑ 점프, Esc 종료
4. 충돌 → 오버레이(다시하기/나가기)

### 핵심 파일
| 파일 | 역할 |
|------|------|
| `src/runnerGame.js` | `RunnerGame` — 트랙·장애물·점프·점수·카메라 |
| `src/main.js` | 버튼·모달·HUD·모드 전환(`runnerMode`) |
| `src/catalog.js` | `RUNNABLE_SOURCE_IDS`, `runnableCharacters()` |
| `src/style.css` | 모달·러너 HUD·primary 버튼 |

### API 스케치
```js
const runner = new RunnerGame(world, {
  onExit: () => leaveRunner(),
  onRestart: () => restartRunner(),
  onHud: (info) => { /* score, distance, speed, gameOver */ },
});
await runner.start(character); // catalog 캐릭터 객체
runner.update(delta);
runner.stop(notify?);
```

### 러너 후보 출처 (`RUNNABLE_SOURCE_IDS`)
quaternius, quaternius_cdn, vuena, kaykit, jsdelivr_kaykit, vibeassets, meshy, almighty, kenney, cinevva, papyszoo, opengameart, khronos, threejs, babylon, founden, modelviewer  
(애니/리그 있을 가능성 높은 출처. Grab3D 리얼 A-포즈 등은 제외.)

## 프로젝트 구조 (핵심)

- `src/main.js` — UI 셸·상태·애니 루프
- `src/equip.js` — 본 팔로워 장착
- `src/scene.js` — Three 씬·IBL/HDRI·`loadGltf` (MeshoptDecoder)
- `src/materials.js` — PhysicalMaterial 업그레이드
- `src/catalog.js` — CHARACTERS / ARMOR / 출처·필터
- `src/characterStore.js` — soft-delete (`localStorage`)
- `public/models/characters/**`, `public/models/armor/**`
- `ASSETS.md` — 라이선스·출처 메모

## 스택·제약 (사용자 규칙)

- **프론트는 Three.js + Vite vanilla JS** (Streamlit/React/Vue 쓰지 말 것 — 이 프로젝트 목적상 3D 인터랙션)
- 응답은 **한국어**
- 커밋/push는 **사용자가 요청할 때만**
- 복잡한 작업은 계획 확인 후 진행

## Git 상태 (인수 시점)

```
## main...origin/main
 M src/catalog.js
 M src/main.js
 M src/style.css
?? src/runnerGame.js
```

원격 HEAD(이미 push됨): `9a40278` — Meshy / Placebound / Stuffin3D 등 HQ 판타지 출처 추가  
로컬만: 달리기 게임 전부

## 이미 끝난 큰 작업

- 다중 출처 캐릭터(최대 ~20 사이트) + soft-delete UI
- 갑옷 슬롯 장착 (목표 50, 현재 카탈로그에 다수)
- 스튜디오 IBL/블룸 (이후 광량·블룸 **약 50% 감소** 적용됨)
- Mint 치비/애니 공주, Grab3D HD, Meshy, Placebound, Stuffin3D 등 HQ 팩
- GitHub 백업: `tenard2-max/Clip` `main`

## 알려진 이슈·주의

- 일부 캐릭터는 본 이름이 달라 장착 시 fallback (`[equip] bone not found…`)
- Vite file watcher `EBUSY` — 대용량 GLB 다운로드 중일 때 흔함, 무시 가능
- THREE.Clock / PCFSoftShadowMap deprecation 경고 있음 (동작엔 지장 없음)
- 러너: 애니 클립이 없으면 T-포즈로 달림 — Run/Walk 클립 우선 재생
- 모달은 `#app` 그리드 깨짐 방지로 `document.body`에 append

## 추천 다음 개선 (선택)

- [x] 달리기 커밋 & push
- [ ] 점수/최고점수 localStorage
- [ ] 장애물 메시를 상자 대신 로우폴리 프랍으로
- [ ] 점프 중 전용 클립 / 착지 이펙트
- [ ] 갑옷 장착 상태로 달리기(장착 복제) — 난이도 높음
- [ ] README에 달리기 조작법 추가
- [ ] 애니 없는 러너 후보를 목록에서 제외(로드 후 클립 검사 또는 화이트리스트)
- [ ] 기존 저퀄 모델 일괄 정리 (피커로 고른 것만 유지)

## 캐릭터 피커

```bash
py -3 tools/character_picker/build_candidates.py   # 100선 갱신
streamlit run tools/character_picker/app.py        # 썸네일+[추가]
```

## 실행

```bash
cd I:\Cursor\Clip
npm install   # 필요 시
npm run dev   # 이미 돌고 있으면 localhost:5173
```

## 사용자 최근 요청 맥락

1. UI에 달리기 게임 버튼 → 달리기 가능 캐릭 선택 → 게임 구현 ✅ (로컬)
2. **「그록봇으로 바통을 넘기자」** ← 지금 이 문서

Grokbot은 위 **미커밋 러너**부터 이어가면 됨. 커밋은 사용자 확인 후.
