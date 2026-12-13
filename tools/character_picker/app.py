"""
고퀄 캐릭터 100선 Streamlit 피커.

실행:
  streamlit run tools/character_picker/app.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import streamlit as st

PICKER = Path(__file__).resolve().parent
if str(PICKER) not in sys.path:
    sys.path.insert(0, str(PICKER))

from add_character import add_candidate, is_added, load_added  # noqa: E402

CAND_PATH = PICKER / "candidates.json"

st.set_page_config(
    page_title="HQ Character Picker · 100선",
    page_icon="🗡️",
    layout="wide",
)

st.title("고퀄 캐릭터 100선")
st.caption("2MB 이상 CC0 후보 · 썸네일 확인 후 [추가]한 것만 다운로드·카탈로그 등록")


@st.cache_data(show_spinner=False)
def load_candidates() -> dict:
    if not CAND_PATH.exists():
        return {"count": 0, "candidates": []}
    return json.loads(CAND_PATH.read_text(encoding="utf-8"))


payload = load_candidates()
candidates = payload.get("candidates") or []

if not candidates:
    st.error("candidates.json 이 없습니다. 먼저 아래를 실행하세요:")
    st.code("py -3 tools/character_picker/build_candidates.py", language="bash")
    st.stop()

added = set(load_added().get("ids", []))
sources = sorted({c["source"] for c in candidates})
styles = sorted({c.get("style") or "—" for c in candidates})

c1, c2, c3, c4 = st.columns([2, 2, 2, 2])
with c1:
    q = st.text_input("검색 (이름/슬러그)", "")
with c2:
    src = st.multiselect("출처", sources, default=sources)
with c3:
    style = st.multiselect("스타일", styles, default=styles)
with c4:
    only_new = st.checkbox("미추가만", value=False)

filtered = []
for c in candidates:
    if c["source"] not in src:
        continue
    if (c.get("style") or "—") not in style:
        continue
    if only_new and (c["id"] in added or is_added(c["id"])):
        continue
    hay = f"{c['name']} {c.get('slug','')} {c['source']}".lower()
    if q.strip() and q.strip().lower() not in hay:
        continue
    filtered.append(c)

st.write(
    f"표시 **{len(filtered)}** / 전체 {len(candidates)} · "
    f"추가됨 **{len(added)}** · 생성 {payload.get('generated', '?')}"
)

cols_per_row = 4
for i in range(0, len(filtered), cols_per_row):
    row = filtered[i : i + cols_per_row]
    cols = st.columns(cols_per_row)
    for col, cand in zip(cols, row):
        with col:
            already = cand["id"] in added or is_added(cand["id"])
            st.markdown(f"**#{cand.get('rank', '?')} {cand['name']}**")
            try:
                st.image(cand["previewUrl"], use_container_width=True)
            except Exception:
                st.info("미리보기 없음")
                if cand.get("pageUrl"):
                    st.markdown(f"[원본 페이지]({cand['pageUrl']})")
            st.caption(
                f"{cand['source']} · {cand['sizeMB']} MB · {cand.get('style', '')} · {cand.get('license', 'CC0')}"
            )
            if already:
                st.success("추가됨")
            else:
                if st.button("추가", key=f"add_{cand['id']}", type="primary"):
                    with st.spinner(f"{cand['name']} 다운로드 중…"):
                        try:
                            result = add_candidate(cand)
                        except Exception as e:
                            st.error(str(e))
                        else:
                            if result.get("ok"):
                                st.success(result.get("message", "완료"))
                                st.cache_data.clear()
                                st.rerun()
                            else:
                                st.error(result.get("message", "실패"))
            if cand.get("pageUrl"):
                st.markdown(f"[미리보기 사이트]({cand['pageUrl']})")
