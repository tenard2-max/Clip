"""선택한 후보 GLB를 다운로드하고 catalog.js CHARACTERS에 등록."""
from __future__ import annotations

import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PICKER = Path(__file__).resolve().parent
ADDED_PATH = PICKER / "added.json"
CATALOG = ROOT / "src" / "catalog.js"
CHARS_DIR = ROOT / "public" / "models" / "characters"
MIN_BYTES = 5 * 1024 * 1024

UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    ),
}

SOURCE_META = {
    "grab3d": {"label": "Grab3D", "url": "https://grab3d.com/"},
    "stuffin3d": {"label": "Stuffin3D", "url": "https://stuffin3d.com/"},
    "mint": {"label": "Mint", "url": "https://mint.gg/"},
}


def load_added() -> dict:
    if ADDED_PATH.exists():
        return json.loads(ADDED_PATH.read_text(encoding="utf-8"))
    return {"ids": []}


def save_added(data: dict) -> None:
    ADDED_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def is_added(candidate_id: str) -> bool:
    return candidate_id in set(load_added().get("ids", []))


def download_glb(url: str, dest: Path, referer: str | None = None) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    headers = dict(UA)
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=300) as r:
        data = r.read()
    if len(data) < 8 or data[:4] != b"glTF":
        raise ValueError(f"Not a GLB (magic={data[:4]!r}, bytes={len(data)})")
    if len(data) < MIN_BYTES:
        raise ValueError(f"File too small: {len(data)} bytes (<2MB)")
    dest.write_bytes(data)
    return len(data)


def _ensure_source_in_catalog(source_id: str) -> None:
    text = CATALOG.read_text(encoding="utf-8")
    if re.search(rf"id:\s*'{re.escape(source_id)}'", text):
        return
    meta = SOURCE_META.get(source_id, {"label": source_id, "url": ""})
    entry = (
        f"  {{ id: '{source_id}', label: '{meta['label']}', url: '{meta['url']}' }},\n"
    )
    # insert before closing of CHARACTER_SOURCES array
    m = re.search(r"(export const CHARACTER_SOURCES = \[\n)([\s\S]*?)(\];)", text)
    if not m:
        raise RuntimeError("CHARACTER_SOURCES not found")
    text = text[: m.end(2)] + entry + text[m.start(3) :]
    CATALOG.write_text(text, encoding="utf-8")


def _append_character(entry: dict) -> None:
    text = CATALOG.read_text(encoding="utf-8")
    if re.search(rf"id:\s*'{re.escape(entry['id'])}'", text):
        return  # already present
    line = (
        "  { "
        f"id: '{entry['id']}', "
        f"name: '{entry['name']}', "
        f"file: '{entry['file']}', "
        f"style: '{entry['style']}', "
        f"sourceId: '{entry['sourceId']}', "
        f"source: '{entry['source']}', "
        f"note: '{entry['note']}' "
        "},\n"
    )
    m = re.search(r"export const CHARACTERS = \[", text)
    if not m:
        raise RuntimeError("CHARACTERS not found")
    start = m.end()
    end_m = re.search(r"\n\];\n\nexport ", text[start:])
    if not end_m:
        end_m = re.search(r"\n\];\n", text[start:])
    if not end_m:
        raise RuntimeError("CHARACTERS closing not found")
    close_at = start + end_m.start()
    text = text[: close_at + 1] + line + text[close_at + 1 :]
    CATALOG.write_text(text, encoding="utf-8")


def add_candidate(candidate: dict) -> dict:
    """Download + register. Returns result dict."""
    cid = candidate["id"]
    if is_added(cid):
        return {"ok": True, "skipped": True, "message": "이미 추가됨"}

    source_id = candidate["sourceId"]
    slug = candidate["slug"]
    # safe filename
    safe = re.sub(r"[^a-z0-9\-]+", "-", slug.lower()).strip("-")
    rel = f"{source_id}/{safe}.glb"
    dest = CHARS_DIR / source_id / f"{safe}.glb"

    size = download_glb(
        candidate["downloadUrl"],
        dest,
        referer=candidate.get("pageUrl"),
    )

    char_id = f"pick_{source_id}_{safe.replace('-', '_')}"[:64]
    anim = " · 애니" if candidate.get("animated") else ""
    note = f"피커 {candidate.get('sizeMB', round(size/1024/1024, 2))}MB{anim}"
    name = candidate["name"].replace("'", "’")

    _ensure_source_in_catalog(source_id)
    _append_character(
        {
            "id": char_id,
            "name": name,
            "file": rel.replace("\\", "/"),
            "style": candidate.get("style") or "cinematic",
            "sourceId": source_id,
            "source": candidate.get("source") or source_id,
            "note": note,
        }
    )

    # 메인 앱이 피커 탭에서 바로 보이도록 기본 힌트 파일
    hint = PICKER / "last_added.json"
    hint.write_text(
        json.dumps(
            {"catalogId": char_id, "file": rel.replace("\\", "/"), "name": name},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    data = load_added()
    ids = set(data.get("ids", []))
    ids.add(cid)
    data["ids"] = sorted(ids)
    data.setdefault("files", {})[cid] = rel.replace("\\", "/")
    save_added(data)

    mb = round(size / 1024 / 1024, 2)
    return {
        "ok": True,
        "skipped": False,
        "message": f"메인 카탈로그에 등록됨 ({mb} MB) · Armory Forge에서「피커추가」탭 확인",
        "file": rel.replace("\\", "/"),
        "catalogId": char_id,
    }


if __name__ == "__main__":
    import sys

    cand_path = PICKER / "candidates.json"
    if not cand_path.exists():
        print("candidates.json 없음 — 먼저 build_candidates.py 실행")
        sys.exit(1)
    payload = json.loads(cand_path.read_text(encoding="utf-8"))
    cid = sys.argv[1] if len(sys.argv) > 1 else None
    if not cid:
        print("usage: add_character.py <candidate_id>")
        sys.exit(1)
    cand = next((c for c in payload["candidates"] if c["id"] == cid), None)
    if not cand:
        print("unknown id", cid)
        sys.exit(1)
    print(add_candidate(cand))
