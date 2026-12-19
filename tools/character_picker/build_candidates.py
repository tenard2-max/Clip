"""
애니 고퀄 캐릭터 100선 (≥5MB, CC0, 미리보기 포함).

우선: Grab3D Rigged(Walk/Run 클립 포함 HD)
보조: Stuffin3D 인물(≥5MB, 정적일 수 있음)

출력: tools/character_picker/candidates.json
"""
from __future__ import annotations

import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "candidates.json"
MIN_BYTES = 5 * 1024 * 1024
TARGET = 100

UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}

FANTASY_RE = re.compile(
    r"(knight|wizard|witch|elf|orc|dwarf|princess|prince|mage|warrior|paladin|"
    r"rogue|archer|samurai|ninja|pirate|queen|king|fairy|sorcer|barbarian|"
    r"assassin|hunter|cleric|druid|monk|ranger|vampire|goblin|troll|demon|"
    r"angel|hero|fantasy|dragonkin|kunoichi|valkyrie|pharaoh|mummy|krampus|"
    r"marine|soldier|guardian|crusader|warlock|leather|hood|viking|beekeeper)",
    re.I,
)

SKIP_RE = re.compile(
    r"(cozy-villager|anatomical|heart|cutaway|workshop|building|cottage|"
    r"ship$|castle|tree$|stollen|chloroplast|fox$|dog$|basilisk|"
    r"plesiosaur|mimic|house|tower$|garage|parking|"
    r"furniture|barrel|sword$|staff$|throne|helmet$|bow$|sleigh|"
    r"sedan|airplane|airport|ambulance|anvil|basket|carousel|convertible|"
    r"hangar|handbag|duffel|suitcase|engine|stairs|seating|rack|stand$|"
    r"workbench|lab-table|scale$|shield$)",
    re.I,
)


def _tok(*words: str) -> str:
    parts = [rf"(?:^|[-_]){re.escape(w)}(?:$|[-_])" for w in words]
    return "(?:" + "|".join(parts) + ")"


HUMANOID_RE = re.compile(
    _tok(
        "man", "woman", "girl", "boy", "female", "male", "teen", "chef", "farmer",
        "scientist", "athlete", "soldier", "pilot", "mechanic", "hiker", "fisherman",
        "guitarist", "judge", "teacher", "explorer", "boxer", "business", "astronaut",
        "inventor", "villager", "warrior", "knight", "wizard", "witch", "elf", "orc",
        "dwarf", "princess", "prince", "mage", "paladin", "rogue", "archer", "samurai",
        "ninja", "pirate", "queen", "king", "fairy", "barbarian", "assassin", "hunter",
        "cleric", "druid", "monk", "ranger", "vampire", "goblin", "troll", "demon",
        "angel", "hero", "dragonkin", "kunoichi", "valkyrie", "pharaoh", "mummy",
        "krampus", "claus", "santa", "beekeeper", "hoodie", "hooded", "captain",
        "guardian", "leather", "armored", "spacesuit", "marine", "skater", "worker",
        "doctor", "nurse", "firefighter", "police", "officer", "vendor", "baker",
        "blacksmith", "gardener", "librarian", "painter", "shopkeeper", "toddler",
        "kid", "grandma", "grandpa", "hiker", "mail",
    ),
    re.I,
)


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read().decode("utf-8", "replace")


def head_bytes(url: str, referer: str | None = None) -> int | None:
    headers = dict(UA)
    if referer:
        headers["Referer"] = referer
    # 1) HEAD
    try:
        req = urllib.request.Request(url, method="HEAD", headers=headers)
        with urllib.request.urlopen(req, timeout=45) as r:
            cl = r.headers.get("Content-Length")
            if cl and cl.isdigit():
                return int(cl)
    except Exception:
        pass
    # 2) GET 헤더만 (일부 CDN은 HEAD에 Content-Length 없음, Range도 무시)
    try:
        headers = dict(UA)
        if referer:
            headers["Referer"] = referer
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=60) as r:
            cl = r.headers.get("Content-Length")
            # 본문은 읽지 않고 연결만 닫음
            if cl and cl.isdigit():
                return int(cl)
            cr = r.headers.get("Content-Range")
            if cr and "/" in cr and cr.split("/")[-1].isdigit():
                return int(cr.split("/")[-1])
    except Exception:
        return None
    return None


def title_from_slug(slug: str) -> str:
    return slug.replace("-", " ").strip().title()


def collect_grab3d(rigged_first: bool = True) -> tuple[list[str], set[str]]:
    """Returns (ordered_slugs, rigged_slug_set)."""
    pages = [
        "https://grab3d.com/free-rigged-3d-models/",
        "https://grab3d.com/models/characters/",
        "https://grab3d.com/models/",
        "https://grab3d.com/",
    ]
    if not rigged_first:
        pages = pages[1:] + pages[:1]

    ordered: list[str] = []
    seen: set[str] = set()
    rigged: set[str] = set()

    for i, url in enumerate(pages):
        try:
            html = fetch(url)
        except Exception as e:
            print(f"[grab3d] skip {url}: {e}")
            continue
        found = []
        for slug in re.findall(r"/m/([a-z0-9\-]+)/", html):
            if slug in seen:
                continue
            if SKIP_RE.search(slug):
                continue
            creature = re.search(
                r"(alien|android|cyborg|dragon|griffin|phoenix|owlbear|mothman|"
                r"yeti|entity|golem|demon|wraith)",
                slug,
                re.I,
            )
            # free-rigged 페이지는 전원 캐릭터로 간주
            if i != 0 and not HUMANOID_RE.search(slug) and not creature:
                continue
            seen.add(slug)
            found.append(slug)
            if i == 0:
                rigged.add(slug)
        ordered.extend(found)
        print(f"  {url} → +{len(found)} (rigged_mark={i == 0})")
    return ordered, rigged


def probe_grab3d(slug: str, rigged_set: set[str]) -> dict | None:
    referer = f"https://grab3d.com/m/{slug}/"
    # HD only (light 제외) — 애니 클립은 Grab3D HD/rigged GLB에 포함
    dl = f"https://grab3d.com/dl/{slug}/{slug}.glb"
    size = head_bytes(dl, referer=referer)
    if size is None or size < MIN_BYTES:
        return None
    animated = slug in rigged_set
    score = 20 if animated else 8
    if FANTASY_RE.search(slug):
        score += 3
    return {
        "id": f"pick_g3d_{slug.replace('-', '_')}",
        "name": title_from_slug(slug),
        "source": "Grab3D",
        "sourceId": "grab3d",
        "style": "realistic",
        "license": "CC0",
        "sizeBytes": size,
        "sizeMB": round(size / (1024 * 1024), 2),
        "previewUrl": f"https://grab3d.com/m/{slug}/og.jpg",
        "downloadUrl": dl,
        "pageUrl": f"https://grab3d.com/m/{slug}/",
        "slug": slug,
        "animated": animated,
        "note": "Rigged · Walk/Run" if animated else "HD character",
        "score": score,
    }


def collect_stuffin() -> list[str]:
    html = fetch("https://stuffin3d.com/categorie/personnages")
    return sorted(set(re.findall(r"/thumbs/([a-z0-9\-]+)\.webp", html)))


def probe_stuffin(slug: str) -> dict | None:
    dl = f"https://stuffin3d.com/assets/{slug}.glb"
    size = head_bytes(dl, referer="https://stuffin3d.com/")
    if size is None or size < MIN_BYTES:
        return None
    return {
        "id": f"pick_s3d_{slug.replace('-', '_')}",
        "name": title_from_slug(slug),
        "source": "Stuffin3D",
        "sourceId": "stuffin3d",
        "style": "cinematic",
        "license": "CC0",
        "sizeBytes": size,
        "sizeMB": round(size / (1024 * 1024), 2),
        "previewUrl": f"https://stuffin3d.com/thumbs/{slug}.webp",
        "downloadUrl": dl,
        "pageUrl": "https://stuffin3d.com/categorie/personnages",
        "slug": slug,
        "animated": False,
        "note": "HQ static (≥5MB)",
        "score": 5 if FANTASY_RE.search(slug) else 3,
    }


def collect_mint_ge5(limit: int = 120) -> list[dict]:
    """Mint 캐릭터 중 ≥5MB 만 (대부분 정적이지만 고용량 필러)."""
    try:
        xml = fetch("https://mint.gg/sitemap/sitemap/free-3d-models.xml")
    except Exception as e:
        print(f"  mint sitemap fail: {e}")
        return []
    locs = re.findall(r"<loc>https://mint\.gg/free-3d-models/([a-z0-9\-]+)</loc>", xml)
    cand = []
    for slug in locs:
        if SKIP_RE.search(slug):
            continue
        if not (
            slug.endswith("-character")
            or FANTASY_RE.search(slug)
            or HUMANOID_RE.search(slug)
        ):
            continue
        if re.search(
            r"(house|tower|castle|ship|skeleton|fossil|boot|stocking|engine)",
            slug,
            re.I,
        ):
            continue
        cand.append(slug)
        if len(cand) >= limit * 3:
            break

    def probe(slug: str) -> dict | None:
        dl = f"https://mint.gg/free-3d-models/download/{slug}"
        size = head_bytes(dl, referer=f"https://mint.gg/free-3d-models/{slug}")
        if size is None or size < MIN_BYTES:
            return None
        return {
            "id": f"pick_mint_{slug.replace('-', '_')}",
            "name": title_from_slug(slug),
            "source": "Mint",
            "sourceId": "mint",
            "style": "cinematic",
            "license": "CC0",
            "sizeBytes": size,
            "sizeMB": round(size / (1024 * 1024), 2),
            "previewUrl": f"https://mint.gg/free-3d-models/{slug}.webp",
            "downloadUrl": dl,
            "pageUrl": f"https://mint.gg/free-3d-models/{slug}",
            "slug": slug,
            "animated": False,
            "note": "HQ Mint ≥5MB",
            "score": 2,
        }

    # 상위 fantasy 우선으로 제한 probe
    fantasy = [s for s in cand if FANTASY_RE.search(s) or s.endswith("-character")]
    other = [s for s in cand if s not in set(fantasy)]
    to_probe = (fantasy + other)[: limit * 2]
    rows = parallel_probe(to_probe, probe, workers=16)
    rows.sort(key=lambda r: -r["sizeBytes"])
    return rows[:limit]


def parallel_probe(items: list, fn, workers: int = 12) -> list[dict]:
    out: list[dict] = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(fn, item): item for item in items}
        for fut in as_completed(futs):
            item = futs[fut]
            try:
                row = fut.result()
            except Exception as e:
                print(f"  fail {item}: {e}")
                continue
            if row:
                flag = "ANI" if row.get("animated") else "---"
                print(f"  OK [{flag}] {row['source']} {row['name']} {row['sizeMB']}MB")
                out.append(row)
            else:
                label = item if isinstance(item, str) else item[0]
                print(f"  skip {label}")
    return out


def main() -> None:
    # 기존 100선 삭제 후 재생성
    if OUT.exists():
        OUT.unlink()
        print("deleted old candidates.json")

    print("=== Grab3D (rigged/animated priority, ≥5MB) ===")
    g_slugs, rigged_set = collect_grab3d()
    print(f"slugs={len(g_slugs)} rigged={len(rigged_set)}")

    def g_probe(slug: str):
        return probe_grab3d(slug, rigged_set)

    grab_rows = parallel_probe(g_slugs, g_probe, workers=14)

    print("=== Stuffin3D personnages (≥5MB filler) ===")
    s_slugs = collect_stuffin()
    stuff_rows = parallel_probe(s_slugs, probe_stuffin, workers=8)

    # Mint ≥5MB 캐릭터로 나머지 채움 (애니 드묾)
    print("=== Mint ≥5MB character filler ===")
    mint_rows = collect_mint_ge5(limit=120)

    # 애니 우선 정렬 → 100선
    all_rows = grab_rows + stuff_rows + mint_rows
    uniq: list[dict] = []
    seen: set[str] = set()
    for row in all_rows:
        key = row["slug"].lower()
        if key in seen:
            continue
        seen.add(key)
        uniq.append(row)

    uniq.sort(
        key=lambda r: (
            -int(bool(r.get("animated"))),
            -r.get("score", 0),
            -r["sizeBytes"],
            r["name"],
        )
    )
    selected = uniq[:TARGET]

    # 100 미달 시 Grab3D Light(≥5MB, 애니 유지)로 패딩
    if len(selected) < TARGET:
        print(f"=== Grab3D Light pad ({len(selected)} → {TARGET}) ===")
        have = {r["slug"] for r in selected}

        def probe_light(slug: str) -> dict | None:
            if f"{slug}-light" in have:
                return None
            referer = f"https://grab3d.com/m/{slug}/"
            dl = f"https://grab3d.com/dl/{slug}/{slug}-light.glb"
            size = head_bytes(dl, referer=referer)
            if size is None or size < MIN_BYTES:
                return None
            return {
                "id": f"pick_g3d_{slug.replace('-', '_')}_light",
                "name": f"{title_from_slug(slug)} (Light)",
                "source": "Grab3D",
                "sourceId": "grab3d",
                "style": "realistic",
                "license": "CC0",
                "sizeBytes": size,
                "sizeMB": round(size / (1024 * 1024), 2),
                "previewUrl": f"https://grab3d.com/m/{slug}/og.jpg",
                "downloadUrl": dl,
                "pageUrl": f"https://grab3d.com/m/{slug}/",
                "slug": f"{slug}-light",
                "animated": True,
                "note": "Rigged Light · Walk/Run · ≥5MB",
                "score": 15,
            }

        light_src = [r["slug"] for r in selected if r.get("animated") and r["source"] == "Grab3D"]
        lights = parallel_probe(light_src, probe_light, workers=14)
        lights.sort(key=lambda r: -r["sizeBytes"])
        for row in lights:
            if len(selected) >= TARGET:
                break
            if row["slug"] in have:
                continue
            selected.append(row)
            have.add(row["slug"])

    # wizard 등 누락 HD 수동 보강
    extras = ["wizard"]
    for slug in extras:
        if len(selected) >= TARGET:
            break
        if any(r["slug"] == slug for r in selected):
            continue
        row = probe_grab3d(slug, rigged_set | {slug})
        if row:
            selected.append(row)

    selected = selected[:TARGET]
    for i, row in enumerate(selected, 1):
        row["rank"] = i

    payload = {
        "generated": datetime.now().isoformat(timespec="seconds"),
        "minBytes": MIN_BYTES,
        "minMB": 5,
        "focus": "animated-hq",
        "count": len(selected),
        "animatedCount": sum(1 for r in selected if r.get("animated")),
        "candidates": selected,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nWrote {len(selected)} candidates (animated={payload['animatedCount']}) → {OUT}")
    by_src: dict[str, int] = {}
    for r in selected:
        by_src[r["source"]] = by_src.get(r["source"], 0) + 1
    print("by source:", by_src)


if __name__ == "__main__":
    main()
