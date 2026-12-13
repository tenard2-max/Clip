# HQ Character Picker (100선)

2MB 이상 CC0 캐릭터를 **미리보기만** 모아 두고, **[추가]** 누른 것만 다운로드·카탈로그에 넣습니다.

## 실행

```bash
# 1) 후보 100선 갱신 (네트워크, 1분 내외)
py -3 tools/character_picker/build_candidates.py

# 2) 피커 UI
streamlit run tools/character_picker/app.py
```

브라우저에서 썸네일·용량·출처를 보고 **추가**를 누릅니다.

## 동작

| 단계 | 설명 |
|------|------|
| 후보 | Grab3D · Stuffin3D · Mint, ≥2MB, 휴머노이드 위주 |
| 추가 | GLB → `public/models/characters/<source>/` + `src/catalog.js` |
| 기록 | `added.json` 에 id 저장 (중복 방지) |

## 파일

- `build_candidates.py` — 후보 수집
- `candidates.json` — 100선 데이터
- `app.py` — Streamlit 갤러리
- `add_character.py` — 다운로드·카탈로그 등록

추가 후 Armory Forge(`npm run dev`)를 새로고침하면 인물 목록에 나타납니다.
