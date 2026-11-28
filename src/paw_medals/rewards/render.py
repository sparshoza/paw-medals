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
    """Shrink the font 1 px at a time until the text fits, then truncate as a last resort."""
    min_size = 28
    font = load_font(family, size, weight)
    while _width(draw, text, font) > max_width and size > min_size:
        size -= 1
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


def _paste_art(canvas: Image.Image, name: str, box: tuple[int, int, int, int]) -> None:
    """Alpha-composite `assets/art/<name>.png` fitted (centred, aspect kept) into `box`."""
    x0, y0, x1, y1 = box
    with Image.open(ASSETS / "art" / f"{name}.png") as src:
        art = ImageOps.contain(src.convert("RGBA"), (x1 - x0, y1 - y0))
    canvas.paste(art, (x0 + (x1 - x0 - art.width) // 2, y0 + (y1 - y0 - art.height) // 2), art)


def _tape(draw: ImageDraw.ImageDraw, cx: int, cy: int, slant: int) -> None:
    """Cobalt parallelogram over a navy copy grown 8 px tall and 11 px wide (sticker outline)."""
    grow, lean = 8, 3

    def shape(g: int, k: int) -> list[tuple[int, int]]:
        return [
            (cx - 100 - slant - g - k, cy - 30 - g),
            (cx + 100 - slant + g - k, cy - 30 - g),
            (cx + 100 + slant + g + k, cy + 30 + g),
            (cx - 100 + slant - g + k, cy + 30 + g),
        ]

    draw.polygon(shape(grow, lean), fill=NAVY)
    draw.polygon(shape(0, 0), fill=COBALT)


def _shrink_offset(start: int, font: Font) -> int:
    """Half the size a fitted line lost, so a shrunk line stays centred in its original band."""
    size = int(getattr(font, "size", start))
    return (start - size) // 2


def render_framed_print(selfie_png: bytes, caption: str) -> bytes:
    """1200x1500 taped-photo print: outlined white frame, square finish selfie, caption."""
    canvas = Image.new("RGB", (1200, 1500), YELLOW)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((92, 122, 1107, 1377), fill=NAVY)
    draw.rectangle((100, 130, 1099, 1369), fill=WHITE)
    draw.rectangle((144, 174, 1055, 1085), fill=NAVY)
    with Image.open(io.BytesIO(selfie_png)) as src:
        photo = ImageOps.exif_transpose(src).convert("RGB")
    canvas.paste(ImageOps.fit(photo, (900, 900)), (150, 180))
    _tape(draw, 200, 130, 24)
    _tape(draw, 1000, 130, -24)
    text, font = fit_caption(draw, caption, 880, 96)
    _text_centered(draw, 600, 1160 + _shrink_offset(96, font), text, font, NAVY)
    return _png(canvas)


def render_reward_card(dog_name: str, title: str, distance_label: str, finished_on: date) -> bytes:
    """1200x800 marigold card, edge to edge (the app shows it with square corners).

    The dog's name leads; "Finisher" sits under it in sentence case, never as an uppercase label
    above it. The medal and the collar charm flank the distance pill and never move: only the
    name and title shrink.
    """
    canvas = Image.new("RGB", (1200, 800), MARIGOLD)
    draw = ImageDraw.Draw(canvas)
    name, name_font = fit_caption(draw, dog_name, 960, 150, "BricolageGrotesque", BOLD)
    _text_centered(draw, 600, 70 + _shrink_offset(150, name_font), name, name_font, NAVY)
    _text_centered(draw, 600, 262, "Finisher", load_font("Inter", 56, MEDIUM), NAVY)
    heading, heading_font = fit_caption(draw, title, 960, 64, "Inter", MEDIUM)
    _text_centered(draw, 600, 350, heading, heading_font, NAVY)
    _paste_art(canvas, "medal-on-navy", (40, 450, 360, 770))
    _paste_art(canvas, "charm-on-navy", (840, 450, 1160, 770))
    label, badge_font = fit_caption(draw, distance_label, 340, 72, "BricolageGrotesque", BOLD)
    badge_w = _width(draw, label, badge_font) + 100
    draw.rounded_rectangle((600 - badge_w // 2, 510, 600 + badge_w // 2, 620), radius=55, fill=NAVY)
    _text_centered(draw, 600, 520, label, badge_font, YELLOW)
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
    if rank <= 3:
        _paste_art(canvas, f"podium-{rank}-on-navy", (340, 60, 860, 580))
        place_font = load_font("BricolageGrotesque", 120, BOLD)
        _text_centered(draw, 600, 590, f"{_ordinal(rank)} place", place_font, YELLOW)
    else:
        # No art below the podium: the ordinal alone, over nine dots.
        place, place_font = fit_caption(draw, _ordinal(rank), 900, 420, "BricolageGrotesque", BOLD)
        _text_centered(draw, 600, 140 + _shrink_offset(420, place_font), place, place_font, YELLOW)
        for i in range(9):
            x = 600 + (i - 4) * 44
            draw.ellipse((x - 9, 641, x + 9, 659), fill=WHITE)
    name, name_font = fit_caption(draw, dog_name, 1000, 110, "BricolageGrotesque", BOLD)
    _text_centered(draw, 600, 735 + _shrink_offset(110, name_font), name, name_font, WHITE)
    # The race and the division on two lines at 68 px, so they still read at about 16 px when the
    # print is shown 280 px wide (one line at 52 px read at about 11 px).
    race, race_font = fit_caption(draw, race_title, 1040, 68, "Inter", REGULAR)
    _text_centered(draw, 600, 870, race, race_font, WHITE)
    division, division_font = fit_caption(draw, board_label(board), 1040, 68, "Inter", REGULAR)
    _text_centered(draw, 600, 950, division, division_font, WHITE)
    # White, not yellow: yellow on cobalt (4.0:1) is for large text only, and this shows small.
    _text_centered(
        draw, 600, 1060, format_elapsed(elapsed_s), load_font("Inter", 64, MEDIUM), WHITE
    )
    return _png(canvas)
