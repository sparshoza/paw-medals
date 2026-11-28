import io
from datetime import date

import pytest
from PIL import Image, ImageDraw

from paw_medals.rewards.render import (
    CAPTION_MAX_CHARS,
    caption_for,
    distance_label,
    fit_caption,
    render_framed_print,
    render_podium_print,
    render_reward_card,
)


def _selfie(size: tuple[int, int] = (300, 200)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, "#3657E8").save(buf, format="PNG")
    return buf.getvalue()


def _open(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    img.load()
    return img


def test_framed_print_is_1200x1500_png() -> None:
    img = _open(render_framed_print(_selfie(), "Biscuit, 100 Mile Challenge!"))
    assert (img.format, img.size) == ("PNG", (1200, 1500))


def test_framed_print_accepts_jpeg_and_tall_photo() -> None:
    buf = io.BytesIO()
    Image.new("RGB", (100, 400), "#FFA63D").save(buf, format="JPEG")
    img = _open(render_framed_print(buf.getvalue(), "Rex"))
    assert img.size == (1200, 1500)


def test_reward_card_is_1200x800_png() -> None:
    data = render_reward_card("Biscuit", "100 Mile Challenge", "100 miles", date(2026, 11, 27))
    img = _open(data)
    assert (img.format, img.size) == ("PNG", (1200, 800))


def test_podium_print_is_png() -> None:
    img = _open(render_podium_print("Biscuit", "November 5K", "medium", 1, 1500))
    assert (img.format, img.size) == ("PNG", (1200, 1200))


def test_long_caption_is_truncated_and_fits() -> None:
    caption = caption_for("Bartholomew Maximilian", "The Extremely Long Challenge Title")
    assert len(caption) <= CAPTION_MAX_CHARS
    assert caption.endswith("...")
    draw = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    fitted, font = fit_caption(draw, "W" * CAPTION_MAX_CHARS, 1200 - 160, 64)
    left, _, right, _ = draw.textbbox((0, 0), fitted, font=font)
    assert right - left <= 1200 - 160


def test_forty_char_caption_fits_in_rendered_width() -> None:
    draw = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    text = "M" * 40
    fitted, font = fit_caption(draw, text, 1200 - 160, 64)
    left, _, right, _ = draw.textbbox((0, 0), fitted, font=font)
    assert right - left <= 1200 - 160


def test_short_caption_untouched() -> None:
    assert caption_for("Rex", "5K") == "Rex, 5K!"


def test_distance_labels() -> None:
    assert distance_label(160934) == "100 miles"
    assert distance_label(80467) == "50 miles"
    assert distance_label(5000) == "5K"
    assert distance_label(10000) == "10K"
    assert distance_label(1609) == "1 mile"


def test_card_is_flat_palette() -> None:
    img = _open(render_reward_card("Biscuit", "Title", "5K", date(2026, 1, 1))).convert("RGB")
    colours = {c for _, c in img.getcolors(maxcolors=1_000_000) or []}
    # The card fills the image: no navy wrapper showing as dark arcs at the rounded corners.
    assert img.getpixel((2, 2)) == (0xFF, 0xA6, 0x3D)
    assert (0xFF, 0xA6, 0x3D) in colours


def test_bundled_fonts_load_and_heading_is_bold() -> None:
    from PIL import ImageFont

    from paw_medals.rewards.render import ASSETS, BOLD, REGULAR, load_font

    for family in ("BricolageGrotesque", "Inter", "Caveat"):
        assert (ASSETS / f"{family}.ttf").is_file()
        assert (ASSETS / f"OFL-{family}.txt").is_file()
        font = load_font(family, 64)
        assert isinstance(font, ImageFont.FreeTypeFont)
        assert font.get_variation_axes()

    heading = load_font("BricolageGrotesque", 120, BOLD)
    light = load_font("BricolageGrotesque", 120, REGULAR)
    assert heading is load_font("BricolageGrotesque", 120, BOLD)

    def ink(font: ImageFont.FreeTypeFont) -> int:
        img = Image.new("L", (900, 200), 0)
        ImageDraw.Draw(img).text((10, 10), "FINISHER", font=font, fill=255)
        return sum(img.histogram()[128:])

    assert ink(heading) > ink(light)


def _texts(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, int, str]]:
    """Records every centred text drawn: (text, top y, fill colour)."""
    from paw_medals.rewards import render

    seen: list[tuple[str, int, str]] = []
    real = render._text_centered

    def spy(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, font: object, fill: str) -> None:
        seen.append((text, y, fill))
        real(draw, cx, y, text, font, fill)  # type: ignore[arg-type]

    monkeypatch.setattr(render, "_text_centered", spy)
    return seen


def test_reward_card_has_no_uppercase_kicker_and_says_finisher_under_the_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen = _texts(monkeypatch)
    render_reward_card("Biscuit", "100 Mile Challenge", "100 miles", date(2026, 11, 27))
    words = [t for t, _, _ in seen]
    assert not any(t.isupper() and len(t) > 1 for t in words)
    y = {t: top for t, top, _ in seen}
    assert "Finisher" in y
    assert y["Finisher"] > y["Biscuit"]


def test_podium_print_has_no_uppercase_label_and_a_white_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen = _texts(monkeypatch)
    render_podium_print("Biscuit", "November 5K", "medium", 2, 2024)
    assert not any(t.isupper() and len(t) > 1 for t, _, _ in seen)
    # Yellow on cobalt is 4.0:1, allowed only for large text; the time is white.
    assert ("33:44", "#FFFFFF") in {(t, fill) for t, _, fill in seen}


# --- art on the prints -------------------------------------------------------------------------


def _art_size(name: str) -> tuple[int, int]:
    from paw_medals.rewards.render import ASSETS

    with Image.open(ASSETS / "art" / f"{name}.png") as im:
        return im.size


def test_art_rasters_exist_with_alpha() -> None:
    from paw_medals.rewards.render import ASSETS

    for name, size in {
        "medal-on-navy": 320,
        "charm-on-navy": 320,
        "podium-1-on-navy": 520,
        "podium-2-on-navy": 520,
        "podium-3-on-navy": 520,
    }.items():
        with Image.open(ASSETS / "art" / f"{name}.png") as im:
            assert im.mode == "RGBA"
            assert im.size == (size, size)
            assert im.getpixel((0, 0))[3] == 0


def test_paste_art_composites_with_alpha() -> None:
    from paw_medals.rewards.render import _paste_art

    canvas = Image.new("RGB", (700, 700), "#FFA63D")
    _paste_art(canvas, "medal-on-navy", (40, 40, 360, 360))
    assert canvas.getpixel((41, 41)) == (0xFF, 0xA6, 0x3D)  # transparent corner keeps the ground
    inside = {canvas.getpixel((x, y)) for x in range(40, 360, 8) for y in range(40, 360, 8)}
    assert len(inside) > 3


def test_reward_card_shows_medal_and_charm_art() -> None:
    img = _open(
        render_reward_card("Biscuit", "100 Mile Challenge", "100 miles", date(2026, 11, 27))
    )
    marigold = (0xFF, 0xA6, 0x3D)
    for box in ((40, 450, 360, 770), (840, 450, 1160, 770)):
        pixels = {
            img.convert("RGB").getpixel((x, y))
            for x in range(box[0], box[2], 6)
            for y in range(box[1], box[3], 6)
        }
        assert len(pixels - {marigold}) >= 3


def test_podium_print_uses_rank_art() -> None:
    prints = [
        _open(render_podium_print("Biscuit", "Dog 5K", "medium", r, 2024)).convert("RGB")
        for r in (1, 2, 3, 4)
    ]
    art_box = (340, 60, 860, 580)
    crops = [p.crop(art_box).tobytes() for p in prints[:3]]
    assert len(set(crops)) == 3
    assert prints[3].size == (1200, 1200)
    # Rank 4 has no art: the art box holds only cobalt and the big yellow ordinal.
    cobalt, yellow = (0x36, 0x57, 0xE8), (0xFF, 0xD2, 0x7A)
    colours = {c for _, c in prints[3].crop(art_box).getcolors(maxcolors=100_000) or []}
    assert (0x1C, 0x1F, 0x3B) not in colours
    assert cobalt in colours and yellow in colours


def test_long_name_never_overlaps_the_art(monkeypatch: pytest.MonkeyPatch) -> None:
    from paw_medals.rewards import render

    drawn: list[tuple[str, int, int, int]] = []  # text, x centre, y, width
    real = render._text_centered

    def spy(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, font: object, fill: str) -> None:
        left, top, right, bottom = draw.textbbox(
            (cx - render._width(draw, text, font) // 2, y), text, font=font
        )  # type: ignore[arg-type]
        drawn.append((text, left, top, right))
        drawn.append((text + "|b", left, bottom, bottom))
        real(draw, cx, y, text, font, fill)  # type: ignore[arg-type]

    monkeypatch.setattr(render, "_text_centered", spy)
    long_name = "W" * 40
    render_reward_card(
        long_name, "The Great Coast Path Challenge Of Doom", "1000 miles", date(2026, 9, 30)
    )
    art_top = 450
    boxes = [(40, 450, 360, 770), (840, 450, 1160, 770)]
    for text, left, top, right in drawn:
        if text.endswith("|b"):
            continue
        bottom = next(t for t in drawn if t[0] == text + "|b")[1]
        if bottom <= art_top:
            continue  # above the art row
        for b in boxes:
            assert right <= b[0] or left >= b[2] or bottom <= b[1] or top >= b[3], text
    # name and title sit wholly above the art row
    for text, _, _, _ in drawn:
        if text.startswith("W") and not text.endswith("|b"):
            assert next(t for t in drawn if t[0] == text + "|b")[1] <= art_top


def test_art_ships_in_wheel(tmp_path: pytest.TempPathFactory) -> None:
    import os
    import shutil
    import subprocess
    import sys
    import zipfile
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    uv_bin = os.environ.get("UV") or shutil.which("uv")  # `uv run` exports UV
    if not uv_bin:
        pytest.skip("uv is not reachable from this interpreter")
    uv = [uv_bin]
    done = subprocess.run(  # noqa: S603
        [*uv, "build", "--wheel", "--offline", "-o", str(tmp_path)],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    if done.returncode != 0:
        pytest.skip(f"wheel build needs the network: {done.stderr[-200:]}")
    wheel = next(Path(str(tmp_path)).glob("*.whl"))
    names = set(zipfile.ZipFile(wheel).namelist())
    for name in ("medal-on-navy", "charm-on-navy", "podium-1-on-navy"):
        assert f"paw_medals/rewards/assets/art/{name}.png" in names
    assert "paw_medals/rewards/assets/Inter.ttf" in names
    assert "paw_medals/seed/selfies/walk-1.png" in names
