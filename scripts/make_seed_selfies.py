"""Draw the canned demo selfies: flat, synthetic owner-and-dog illustrations (no photos, no faces).

Run: python scripts/make_seed_selfies.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

NAVY = "#1C1F3B"
COBALT = "#3657E8"
MARIGOLD = "#FFA63D"
CORAL = "#C8402B"
YELLOW = "#FFD27A"
SIZE = 480
OUT = Path(__file__).resolve().parent.parent / "src" / "paw_medals" / "seed" / "selfies"


def dog(d: ImageDraw.ImageDraw, cx: int, cy: int, fur: str, ear: str, scale: float = 1.0) -> None:
    """A front-facing dog head: ears, head, snout, nose and two dot eyes."""
    s = scale
    d.ellipse([cx - 95 * s, cy - 40 * s, cx - 45 * s, cy + 70 * s], fill=ear)
    d.ellipse([cx + 45 * s, cy - 40 * s, cx + 95 * s, cy + 70 * s], fill=ear)
    d.ellipse([cx - 70 * s, cy - 70 * s, cx + 70 * s, cy + 70 * s], fill=fur)
    d.ellipse([cx - 38 * s, cy + 5 * s, cx + 38 * s, cy + 65 * s], fill=YELLOW)
    d.ellipse([cx - 14 * s, cy + 12 * s, cx + 14 * s, cy + 32 * s], fill=NAVY)
    for dx in (-30, 30):
        d.ellipse([cx + (dx - 8) * s, cy - 22 * s, cx + (dx + 8) * s, cy - 6 * s], fill=NAVY)


def owner(d: ImageDraw.ImageDraw, cx: int, cy: int, shirt: str, hair: str) -> None:
    """A faceless owner: shoulders, head and a hair cap."""
    d.ellipse([cx - 120, cy + 90, cx + 120, cy + 330], fill=shirt)
    d.ellipse([cx - 60, cy - 70, cx + 60, cy + 70], fill=YELLOW, outline=NAVY, width=6)
    d.pieslice([cx - 66, cy - 80, cx + 66, cy + 50], 180, 360, fill=hair)


def scene(name: str, sky: str, ground: str, shirt: str, hair: str, fur: str, ear: str) -> None:
    img = Image.new("RGB", (SIZE, SIZE), sky)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 340, SIZE, SIZE], fill=ground)
    d.ellipse([360, 40, 440, 120], fill=MARIGOLD)
    owner(d, 150, 170, shirt, hair)
    dog(d, 330, 300, fur, ear)
    img.quantize(colors=16).save(OUT / f"{name}.png", optimize=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    scene("walk-1", YELLOW, COBALT, CORAL, NAVY, MARIGOLD, CORAL)
    scene("walk-2", COBALT, NAVY, MARIGOLD, NAVY, YELLOW, MARIGOLD)
    scene("walk-3", MARIGOLD, NAVY, COBALT, CORAL, NAVY, COBALT)
    scene("walk-4", YELLOW, CORAL, NAVY, MARIGOLD, COBALT, NAVY)


if __name__ == "__main__":
    main()
