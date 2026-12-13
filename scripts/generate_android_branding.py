#!/usr/bin/env python3
"""방패와 검으로 Armory Forge 아이콘·스플래시를 모든 밀도에 그린다.

원본 이미지는 쓰지 않는다. Pillow로 절차적으로 그린 뒤 축소한다.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

BG = (22, 17, 28, 255)
BG_RGB = (18, 14, 24, 255)
GOLD = (212, 180, 90, 255)
GOLD_DIM = (138, 106, 47, 255)
STEEL = (230, 234, 242, 255)
STEEL_LINE = (168, 176, 188, 255)
LEATHER = (90, 48, 32, 255)

LAUNCHER = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
FOREGROUND = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}
PORT = {
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (1080, 1920),
    "drawable-port-xxxhdpi": (1440, 2560),
}
LAND = {
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
}


def font(size: int) -> ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSerif-Bold.ttf",
    ]
    for path in candidates:
        if Path(path).is_file():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_emblem(canvas: Image.Image, cx: float, cy: float, height: float) -> None:
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    width = height * 0.92

    def pt(x: float, y: float) -> tuple[float, float]:
        return (cx + x * width, cy + y * height)

    shield = [pt(-0.46, -0.40), pt(0.46, -0.40), pt(0.50, 0.04), pt(0.0, 0.50), pt(-0.50, 0.04)]
    draw.polygon(shield, fill=GOLD)
    inner = [pt(-0.34, -0.28), pt(0.34, -0.28), pt(0.36, 0.04), pt(0.0, 0.36), pt(-0.36, 0.04)]
    draw.polygon(inner, fill=BG)
    blade = [
        pt(0.0, -0.48),
        pt(0.07, -0.36),
        pt(0.055, 0.14),
        pt(-0.055, 0.14),
        pt(-0.07, -0.36),
    ]
    draw.polygon(blade, fill=STEEL)
    draw.line([pt(0.0, -0.36), pt(0.0, 0.08)], fill=STEEL_LINE, width=max(1, int(height * 0.012)))
    guard = [pt(-0.30, 0.12), pt(0.30, 0.12), pt(0.30, 0.20), pt(-0.30, 0.20)]
    draw.polygon(guard, fill=GOLD)
    grip = [pt(-0.055, 0.20), pt(0.055, 0.20), pt(0.055, 0.40), pt(-0.055, 0.40)]
    draw.polygon(grip, fill=LEATHER)
    radius = width * 0.085
    pommel_y = cy + 0.39 * height
    draw.ellipse([cx - radius, pommel_y, cx + radius, pommel_y + radius * 2], fill=GOLD, outline=GOLD_DIM)
    canvas.alpha_composite(layer)


def master_icon(size: int, *, transparent: bool, emblem_ratio: float) -> Image.Image:
    scale = 4
    big = size * scale
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0) if transparent else BG)
    draw_emblem(image, big / 2, big / 2, big * emblem_ratio)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def splash(width: int, height: int) -> Image.Image:
    image = Image.new("RGBA", (width, height), BG_RGB)
    emblem_h = min(width, height) * 0.42
    draw_emblem(image, width / 2, height * 0.42, emblem_h)
    draw = ImageDraw.Draw(image)
    text = "ARMORY FORGE"
    text_size = max(12, int(min(width, height) * 0.055))
    face = font(text_size)
    box = draw.textbbox((0, 0), text, font=face)
    text_w = box[2] - box[0]
    text_h = box[3] - box[1]
    x = (width - text_w) / 2
    y = height * 0.42 + emblem_h * 0.58
    draw.text((x, y), text, font=face, fill=GOLD)
    # 아주 낮은 화면에서 글자가 밖으로 나가지 않게 한 번 더 붙인다.
    if y + text_h > height - 8:
        draw.rectangle([0, height - text_h - 16, width, height], fill=BG_RGB)
        draw.text(((width - text_w) / 2, height - text_h - 10), text, font=face, fill=GOLD)
    return image


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("res", type=Path, help="android/app/src/main/res 경로")
    args = parser.parse_args()
    res: Path = args.res
    for folder, size in LAUNCHER.items():
        icon = master_icon(size, transparent=False, emblem_ratio=0.72)
        save(icon, res / folder / "ic_launcher.png")
        save(icon, res / folder / "ic_launcher_round.png")
    for folder, size in FOREGROUND.items():
        # 적응형 아이콘의 안전 영역(가운데 약 66%) 안에 문장을 둔다.
        save(master_icon(size, transparent=True, emblem_ratio=0.50), res / folder / "ic_launcher_foreground.png")
    for folder, (width, height) in {**PORT, **LAND}.items():
        save(splash(width, height), res / folder / "splash.png")
    save(splash(480, 800), res / "drawable" / "splash.png")
    print(f"wrote branding under {res}")


if __name__ == "__main__":
    main()
