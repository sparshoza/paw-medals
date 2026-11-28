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
