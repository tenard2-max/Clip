# Animated HQ Character Picker (100선)

**5MB 이상** · Grab3D Rigged(Walk/Run) 우선 · Light HD 패딩 · Stuffin3D 보조

**[메인에 추가]** 클릭 시 즉시:

1. GLB → `public/models/characters/<source>/`
2. `src/catalog.js` 등록
3. Armory Forge **피커추가** 탭에서 선택 (`npm run dev` 새로고침)

## 실행

```bash
py -3 tools/character_picker/build_candidates.py
streamlit run tools/character_picker/app.py
```

## 기준

| 항목 | 값 |
|------|-----|
| 최소 용량 | 5MB |
| 우선 | Grab3D free-rigged (애니 클립) |
| 패딩 | Grab3D Light ≥5MB (애니 유지) |
| 보조 | Stuffin3D 인물 ≥5MB |
