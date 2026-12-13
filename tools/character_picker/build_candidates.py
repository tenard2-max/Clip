"""
CC0 고퀄 캐릭터 후보 100선 구축 (≥2MB, 미리보기 이미지 포함).

출처: Grab3D · Stuffin3D · Mint
출력: tools/character_picker/candidates.json
"""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "candidates.json"
CATALOG = ROOT / "src" / "catalog.js"
MIN_BYTES = 2 * 1024 * 1024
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
    r"assassin|hunter|cleric|druid|monk|ranger|necromancer|vampire|skeleton|"
    r"goblin|troll|demon|angel|hero|anime|chibi|fantasy|dragon|kunoichi|"
    r"valkyrie|pharaoh|samurai|pirate|medieval|armor|armour|soldier|guardian|"
    r"crusader|warlock|enchantress|mermaid|cyborg|alien-warrior|space-marine)",
    re.I,
)
SKIP_RE = re.compile(
    r"(anatomical|brain|ear|eye|foot|hand|heart|kidney|liver|lung|"
    r"skull|spine|spleen|stomach|torso|mansion|motorcycle|trolley|penguin|"
    r"tv$|jet|biplane|drone|balloon|cargo|furniture|barrel|sword$|staff$|"
    r"throne|chest$|grimoire|helmet$|bow$|glaive|katana|hammer|kart|"
    r"cozy-villager|head$|cross-section|house|tower|castle|ship|boat|"
    r"classroom|bedroom|cafe|kitchen|garage|parking|palace|longhouse|"
    r"longship|workshop|building|tree|stollen|chloroplast|cutaway|"
    r"tractor|hoverboard|backpack|stick|pole|suv|car$|chimney|"
    r"village|inn|diorama|range$|pot$|fox$|dog$|dragon$|owlbear|"
    r"basilisk|plesiosaur|mothman|yeti$|entity$|mech$|"
    r"figurine|bust|base-mesh|keychain|toy$|skeleton|fossil|stocking|"
    r"boot$|broom|porch|bookshelf|shelf|bench|torch|carrier|truck|"
    r"van$|controller|microcontroller|statue|armor$|robe$|hat$|cape$|"
    r"tiara|gown|headdress|fangs|cauldron|mantis|dish|ewer|socket|"
    r"chair|cradle|bed$|shelf|swing|nutcracker|drummer)",
    re.I,
)

def _tok(*words: str) -> str:
    """슬러그 토큰 경계((^|-|_)word($|-|_)) 매칭."""
    parts = []
    for w in words:
        parts.append(rf"(?:^|[-_]){re.escape(w)}(?:$|[-_])")
    return "(?:" + "|".join(parts) + ")"


# Grab3D / 공통: 휴머노이드·판타지 인물에 가까운 슬러그만 (부분문자열 man≠roman)
HUMANOID_RE = re.compile(
    _tok(
        "man",
        "woman",
        "girl",
        "boy",
        "female",
        "male",
        "teen",
        "chef",
        "farmer",
        "scientist",
        "athlete",
        "soldier",
        "pilot",
        "mechanic",
        "hiker",
        "fisherman",
        "guitarist",
        "judge",
        "teacher",
        "explorer",
        "boxer",
        "business",
        "astronaut",
        "inventor",
        "villager",
        "warrior",
        "knight",
        "wizard",
        "witch",
        "elf",
        "orc",
        "dwarf",
        "princess",
        "prince",
        "mage",
        "paladin",
        "rogue",
        "archer",
        "samurai",
        "ninja",
        "pirate",
        "queen",
        "king",
        "fairy",
        "sorcer",
        "barbarian",
        "assassin",
        "hunter",
        "cleric",
        "druid",
        "monk",
        "ranger",
        "vampire",
        "goblin",
        "troll",
        "demon",
        "angel",
        "hero",
        "anime",
        "chibi",
        "fantasy",
        "dragonkin",
        "kunoichi",
        "valkyrie",
        "pharaoh",
        "mummy",
        "krampus",
        "claus",
        "santa",
        "beekeeper",
        "hoodie",
        "hooded",
        "captain",
        "guardian",
        "crusader",
        "warlock",
        "cyborg",
        "avatar",
        "human",
        "character",
        "nurse",
        "maid",
        "idol",
        "reaper",
        "ronin",
        "swordsman",
        "superhero",
        "healer",
        "detective",
        "butler",
        "martial",
        "mecha-girl",
        "mecha-pilot",
        "camouflage",
        "leather",
        "armored",
        "armour",
        "spacesuit",
        "anubis",
        "mermaid",
        "giant",
        "paladin",
        "maharaja",
        "maharani",
        "viking",
        "samurai",
        "trooper",
        "cyborg",
        "endoskeleton",
    )
    + r"|(?:^|[-_])(?:sorceress|enchantress|necromancer)(?:$|[-_])",
    re.I,
)


def fetch(url: str, referer: str | None = None) -> str:
    headers = dict(UA)
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read().decode("utf-8", "replace")


def head_bytes(url: str, referer: str | None = None) -> int | None:
    headers = dict(UA)
    if referer:
        headers["Referer"] = referer
    # Prefer HEAD
    try:
        req = urllib.request.Request(url, method="HEAD", headers=headers)
        with urllib.request.urlopen(req, timeout=45) as r:
            cl = r.headers.get("Content-Length")
            if cl and cl.isdigit():
                return int(cl)
    except Exception:
        pass
    # Range fallback
    try:
        headers = dict(UA)
        if referer:
            headers["Referer"] = referer
        headers["Range"] = "bytes=0-0"
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=45) as r:
            cr = r.headers.get("Content-Range")
            if cr and "/" in cr:
                total = cr.split("/")[-1]
                if total.isdigit():
                    return int(total)
            cl = r.headers.get("Content-Length")
            if cl and cl.isdigit():
                return int(cl)
    except Exception:
        return None
    return None


def title_from_slug(slug: str) -> str:
    return slug.replace("-", " ").strip().title()


def owned_slugs() -> set[str]:
    """Slugs / stems already in catalog or on disk."""
    owned: set[str] = set()
    if CATALOG.exists():
        text = CATALOG.read_text(encoding="utf-8")
        for m in re.finditer(r"file:\s*'([^']+\.glb)'", text):
            stem = Path(m.group(1)).stem.lower()
            owned.add(stem)
            owned.add(stem.replace("_", "-"))
    chars_dir = ROOT / "public" / "models" / "characters"
    if chars_dir.exists():
        for p in chars_dir.rglob("*.glb"):
            owned.add(p.stem.lower())
            owned.add(p.stem.lower().replace("_", "-"))
    return owned


def collect_grab3d_slugs() -> list[str]:
    pages = [
        "https://grab3d.com/models/characters/",
        "https://grab3d.com/free-rigged-3d-models/",
        "https://grab3d.com/models/",
    ]
    seen: set[str] = set()
    ordered: list[str] = []
    for url in pages:
        try:
            html = fetch(url)
        except Exception as e:
            print(f"[grab3d] skip {url}: {e}")
            continue
        for slug in re.findall(r"/m/([a-z0-9\-]+)/", html):
            if slug.startswith("cozy-villager"):
                continue
            if SKIP_RE.search(slug) and not HUMANOID_RE.search(slug):
                continue
            if not HUMANOID_RE.search(slug):
                continue
            if slug not in seen:
                seen.add(slug)
                ordered.append(slug)
    return ordered


def probe_grab3d(slug: str) -> dict | None:
    dl = f"https://grab3d.com/dl/{slug}/{slug}.glb"
    size = head_bytes(dl, referer=f"https://grab3d.com/m/{slug}/")
    if size is None or size < MIN_BYTES:
        # try light only if full missing — still must be ≥2MB
        light = f"https://grab3d.com/dl/{slug}/{slug}-light.glb"
        size = head_bytes(light, referer=f"https://grab3d.com/m/{slug}/")
        if size is None or size < MIN_BYTES:
            return None
        dl = light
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
        "score": 3 if FANTASY_RE.search(slug) else 1,
    }


def collect_stuffin_slugs() -> list[str]:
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
        "pageUrl": f"https://stuffin3d.com/free-3d-models",
        "slug": slug,
        "score": 4,
    }


JUNK_EXTRA_RE = re.compile(
    r"(engine|4x4|rooftop|platform|station|egg$|crab|fish$|stone$|rune|"
    r"canteen|amphitheater|colosseum|pantheon|aqueduct|temple|church|"
    r"mandir|dargah|neighborhood|suburban|chariot|hideout|bucket|"
    r"slime|cannon|shield|axe$|dagger|gauntlet|crystal|mushroom|"
    r"spaniel|cobra|catfish|squid|conch|chess|kicking-pad|spray|"
    r"heart-cutaway|workshop|building$|off-road|tin-toy|kaiju|"
    r"giant-robot|scary-clown|walker$|monster$)",
    re.I,
)


def collect_mint_slugs(limit_probe: int = 700) -> list[str]:
    """Fantasy-leaning character slugs from Mint sitemap."""
    xml = fetch("https://mint.gg/sitemap/sitemap/free-3d-models.xml")
    locs = re.findall(r"<loc>https://mint\.gg/free-3d-models/([a-z0-9\-]+)</loc>", xml)
    with_character: list[str] = []
    fantasy: list[str] = []
    other: list[str] = []
    for slug in locs:
        if SKIP_RE.search(slug) or JUNK_EXTRA_RE.search(slug):
            continue
        if not HUMANOID_RE.search(slug):
            continue
        if re.search(
            r"(house|tower|castle|ship|boat|classroom|garage|parking|palace|"
            r"workshop|building|village|inn|diorama|tree|mech$|rooftop|"
            r"platform|station|engine|4x4)",
            slug,
            re.I,
        ):
            continue
        if slug.endswith("-character") or "-character-" in slug:
            with_character.append(slug)
        elif FANTASY_RE.search(slug):
            fantasy.append(slug)
        else:
            other.append(slug)
    ordered = []
    seen = set()
    for s in with_character + fantasy + other:
        if s not in seen:
            seen.add(s)
            ordered.append(s)
        if len(ordered) >= limit_probe:
            break
    return ordered


def probe_mint(slug: str) -> dict | None:
    dl = f"https://mint.gg/free-3d-models/download/{slug}"
    size = head_bytes(dl, referer=f"https://mint.gg/free-3d-models/{slug}")
    if size is None or size < MIN_BYTES:
        return None
    # style guess
    style = "chibi" if re.search(r"chibi|anime|cartoon", slug, re.I) else "cinematic"
    if re.search(r"realistic|human|male|female|man|woman", slug, re.I) and style != "chibi":
        style = "realistic"
    return {
        "id": f"pick_mint_{slug.replace('-', '_')}",
        "name": title_from_slug(slug),
        "source": "Mint",
        "sourceId": "mint",
        "style": style,
        "license": "CC0",
        "sizeBytes": size,
        "sizeMB": round(size / (1024 * 1024), 2),
        "previewUrl": f"https://mint.gg/free-3d-models/{slug}.webp",
        "downloadUrl": dl,
        "pageUrl": f"https://mint.gg/free-3d-models/{slug}",
        "slug": slug,
        "score": 5 if FANTASY_RE.search(slug) else 2,
    }


def parallel_probe(items: list[str], fn, workers: int = 12) -> list[dict]:
    out: list[dict] = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(fn, s): s for s in items}
        for fut in as_completed(futs):
            slug = futs[fut]
            try:
                row = fut.result()
            except Exception as e:
                print(f"  fail {slug}: {e}")
                continue
            if row:
                out.append(row)
                print(f"  OK {row['source']} {row['name']} {row['sizeMB']}MB")
            else:
                print(f"  skip {slug}")
    return out


def main() -> None:
    owned = owned_slugs()
    print(f"owned stems: {len(owned)}")

    candidates: list[dict] = []

    print("=== Grab3D ===")
    g_slugs = [s for s in collect_grab3d_slugs() if s not in owned]
    print(f"slugs to probe: {len(g_slugs)}")
    candidates.extend(parallel_probe(g_slugs, probe_grab3d))

    print("=== Stuffin3D ===")
    s_slugs = [s for s in collect_stuffin_slugs() if s not in owned]
    print(f"slugs to probe: {len(s_slugs)}")
    candidates.extend(parallel_probe(s_slugs, probe_stuffin, workers=8))

    # Fill remaining with Mint
    need = max(0, TARGET - len(candidates) + 80)
    print(f"=== Mint (need ~{need}+ buffer) ===")
    m_slugs = [s for s in collect_mint_slugs(limit_probe=800) if s not in owned]
    print(f"slugs to probe: {len(m_slugs)}")
    mint_rows = parallel_probe(m_slugs, probe_mint, workers=16)
    candidates.extend(mint_rows)

    # Deduplicate + drop non-humanoid leftovers
    uniq: list[dict] = []
    seen_keys: set[str] = set()
    for row in candidates:
        key = row["slug"].lower()
        if key in seen_keys or key in owned:
            continue
        if row["source"] == "Stuffin3D":
            # Stuffin 인물 카테고리는 그대로 통과 (skeleton 캐릭 포함)
            pass
        else:
            if SKIP_RE.search(key):
                continue
            if not HUMANOID_RE.search(key):
                continue
        if JUNK_EXTRA_RE.search(key):
            continue
        if re.search(
            r"(house|tower|castle|ship|boat|classroom|garage|parking|palace|"
            r"workshop|building|village|inn|tree|stollen|chloroplast|cutaway|"
            r"tractor|backpack|fox$|dog$|dragon$|owlbear|basilisk|plesiosaur|"
            r"mothman|entity$|chimney|longship|longhouse|stocking|boot|"
            r"skeleton|fossil|bookshelf|porch|torch|carrier|truck|van$|"
            r"engine|4x4|rooftop|platform|station)",
            key,
            re.I,
        ):
            continue
        seen_keys.add(key)
        uniq.append(row)

    # 출처 균형: Grab3D·Stuffin3D 우선 채운 뒤 Mint로 100 맞춤
    uniq.sort(key=lambda r: (-r.get("score", 0), -r["sizeBytes"], r["name"]))
    by_src: dict[str, list[dict]] = {"Grab3D": [], "Stuffin3D": [], "Mint": []}
    for row in uniq:
        by_src.setdefault(row["source"], []).append(row)

    selected: list[dict] = []
    for src in ("Grab3D", "Stuffin3D"):
        selected.extend(by_src.get(src, []))
    mint_need = max(0, TARGET - len(selected))
    selected.extend(by_src.get("Mint", [])[:mint_need])
    selected = selected[:TARGET]

    for i, row in enumerate(selected, 1):
        row["rank"] = i

    payload = {
        "generated": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "minBytes": MIN_BYTES,
        "count": len(selected),
        "candidates": selected,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nWrote {len(selected)} candidates → {OUT}")
    by_src: dict[str, int] = {}
    for r in selected:
        by_src[r["source"]] = by_src.get(r["source"], 0) + 1
    print("by source:", by_src)


if __name__ == "__main__":
    main()
