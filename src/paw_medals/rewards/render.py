"""Reward renderers: reward card, framed finish-selfie print and podium print, as PNG bytes.

Flat colours only: no gradients, glows or shadows.
"""

import functools
import io
from datetime import date
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

NAVY = "#1C1F3B"
COBALT = "#3657E8"
MARIGOLD = "#FFA63D"
CORAL = "#C8402B"
YELLOW = "#FFD27A"
WHITE = "#FFFFFF"

ASSETS = Path(__file__).resolve().parent / "assets"
CAPTION_MAX_CHARS = 40
MILE_M = 1609.344

Font = ImageFont.FreeTypeFont | ImageFont.ImageFont


REGULAR = 400
MEDIUM = 500
BOLD = 700


@functools.lru_cache(maxsize=128)
def load_font(family: str, size: int, weight: int = REGULAR) -> Font:
    """`assets/<family>.ttf` at `weight` when present, else Pillow's built-in scalable font.

    The bundled fonts are variable fonts: the weight axis is set (clamped to its range) and
    every other axis stays at its default.
    """
    path = ASSETS / f"{family}.ttf"
    if not path.is_file():
        return ImageFont.load_default(size=size)
    font = ImageFont.truetype(str(path), size)
    try:
        axes = font.get_variation_axes()  # type: ignore[no-untyped-call]
    except (OSError, AttributeError):
        return font
    values: list[float] = []
    for axis in axes:
        if axis["name"] in (b"Weight", "Weight"):
            values.append(float(min(max(weight, axis["minimum"]), axis["maximum"])))
        else:
            values.append(float(axis["default"]))
    font.set_variation_by_axes(values)  # type: ignore[no-untyped-call]
    return font


def _width(draw: ImageDraw.ImageDraw, text: str, font: Font) -> int:
    left, _, right, _ = draw.textbbox((0, 0), text, font=font)
    return int(right - left)


def _text_centered(
    draw: ImageDraw.ImageDraw,
    cx: int,
    y: int,
    text: str,
    font: Font,
    fill: str,
) -> None:
    draw.text((cx - _width(draw, text, font) // 2, y), text, font=font, fill=fill)


def _png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG")
    return buf.getvalue()


def caption_for(dog_name: str, title: str) -> str:
    """`<dog>, <title>!`, cut to 40 characters with an ellipsis when longer."""
    text = f"{dog_name}, {title}!"
    if len(text) <= CAPTION_MAX_CHARS:
        return text
    return text[: CAPTION_MAX_CHARS - 3].rstrip() + "..."


def fit_caption(
    draw: ImageDraw.ImageDraw,
    text: str,
    max_width: int,
    size: int,
    family: str = "Caveat",
    weight: int = BOLD,
) -> tuple[str, Font]:
    """Shrink the font until the text fits, then truncate as a last resort."""
    min_size = 28
    font = load_font(family, size, weight)
    while _width(draw, text, font) > max_width and size > min_size:
        size -= 4
        font = load_font(family, size, weight)
    while _width(draw, text, font) > max_width and len(text) > 4:
        text = text[:-4].rstrip() + "..."
    return text, font


def distance_label(distance_m: int) -> str:
    """`100 miles` for mile goals, `5K` for kilometre distances."""
    if distance_m > 0 and distance_m % 1000 == 0:
        return f"{distance_m // 1000}K"
    miles = round(distance_m / MILE_M)
    if miles >= 1 and abs(distance_m - miles * MILE_M) <= 2:
        return f"{miles} mile" + ("" if miles == 1 else "s")
    km = f"{distance_m / 1000:.1f}".rstrip("0").rstrip(".")
    return f"{km}K"


def _tape(draw: ImageDraw.ImageDraw, cx: int, cy: int, slant: int) -> None:
    draw.polygon(
        [
            (cx - 100 - slant, cy - 30),
            (cx + 100 - slant, cy - 30),
            (cx + 100 + slant, cy + 30),
            (cx - 100 + slant, cy + 30),
        ],
        fill=MARIGOLD,
    )


def render_framed_print(selfie_png: bytes, caption: str) -> bytes:
    """1200x1500 taped-photo print: white border, finish selfie, handwritten caption."""
    canvas = Image.new("RGB", (1200, 1500), YELLOW)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((100, 120, 1100, 1400), fill=WHITE)
    with Image.open(io.BytesIO(selfie_png)) as src:
        photo = ImageOps.exif_transpose(src).convert("RGB")
    canvas.paste(ImageOps.fit(photo, (900, 1000)), (150, 170))
    _tape(draw, 200, 120, 24)
    _tape(draw, 1000, 120, -24)
    text, font = fit_caption(draw, caption, 880, 96)
    _text_centered(draw, 600, 1230, text, font, NAVY)
    return _png(canvas)


def render_reward_card(dog_name: str, title: str, distance_label: str, finished_on: date) -> bytes:
    """1200x800 marigold card, edge to edge (the app shows it with square corners).

    The dog's name leads; "Finisher" sits under it in sentence case, never as an uppercase label
    above it.
    """
    canvas = Image.new("RGB", (1200, 800), MARIGOLD)
    draw = ImageDraw.Draw(canvas)
    name, name_font = fit_caption(draw, dog_name, 960, 150, "BricolageGrotesque", BOLD)
    _text_centered(draw, 600, 90, name, name_font, NAVY)
    _text_centered(draw, 600, 280, "Finisher", load_font("Inter", 56, MEDIUM), NAVY)
    heading, heading_font = fit_caption(draw, title, 960, 64, "Inter", MEDIUM)
    _text_centered(draw, 600, 380, heading, heading_font, NAVY)
    badge_font = load_font("BricolageGrotesque", 72, BOLD)
    badge_w = _width(draw, distance_label, badge_font) + 100
    draw.rounded_rectangle((600 - badge_w // 2, 510, 600 + badge_w // 2, 620), radius=55, fill=NAVY)
    _text_centered(draw, 600, 520, distance_label, badge_font, YELLOW)
    stamp = f"{finished_on:%B} {finished_on.day}, {finished_on.year}"
    _text_centered(draw, 600, 660, stamp, load_font("Inter", 40), NAVY)
    return _png(canvas)


def format_elapsed(elapsed_s: int) -> str:
    hours, rest = divmod(max(elapsed_s, 0), 3600)
    minutes, seconds = divmod(rest, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes}:{seconds:02d}"


def _ordinal(n: int) -> str:
    if 10 <= n % 100 <= 20:
        return f"{n}th"
    suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def board_label(board: str) -> str:
    return "Senior" if board == "senior" else f"{board.capitalize()} division"


def render_podium_print(
    dog_name: str, race_title: str, board: str, rank: int, elapsed_s: int
) -> bytes:
    """1200x1200 podium print: big place, dog, race and finishing time."""
    canvas = Image.new("RGB", (1200, 1200), COBALT)
    draw = ImageDraw.Draw(canvas)
    # No label above the place: the big ordinal on the yellow disc says it.
    draw.ellipse((300, 160, 900, 760), fill=YELLOW)
    place = _ordinal(rank)
    place_font = load_font("BricolageGrotesque", 260, BOLD)
    _text_centered(draw, 600, 360, place, place_font, NAVY)
    name, name_font = fit_caption(draw, dog_name, 1000, 110, "BricolageGrotesque", BOLD)
    _text_centered(draw, 600, 850, name, name_font, WHITE)
    race, race_font = fit_caption(
        draw, f"{race_title}, {board_label(board)}", 1040, 52, "Inter", REGULAR
    )
    _text_centered(draw, 600, 990, race, race_font, WHITE)
    # White, not yellow: yellow on cobalt (4.0:1) is for large text only, and this shows small.
    _text_centered(
        draw, 600, 1070, format_elapsed(elapsed_s), load_font("Inter", 64, MEDIUM), WHITE
    )
    return _png(canvas)
