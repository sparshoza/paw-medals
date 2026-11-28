import io
from datetime import date
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

from paw_medals.rewards.render import (
    CAPTION_MAX_CHARS,
    caption_for,
    distance_label,
    fit_caption,
    load_font,
    render_framed_print,
    render_podium_print,
    render_reward_card,
)
from paw_medals.rewards.render import (
    REGULAR as REGULAR_WEIGHT,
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


def _drawn(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, int, tuple[int, int, int, int]]]:
    """Records every centred text drawn: (text, font size, ink box on the canvas)."""
    from paw_medals.rewards import render

    seen: list[tuple[str, int, tuple[int, int, int, int]]] = []
    real = render._text_centered

    def spy(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, font: object, fill: str) -> None:
        left, top, right, bottom = draw.textbbox((0, 0), text, font=font)  # type: ignore[arg-type]
        x = cx - (right - left) // 2
        size = int(getattr(font, "size", 0))
        seen.append((text, size, (x + int(left), y + int(top), x + int(right), y + int(bottom))))
        real(draw, cx, y, text, font, fill)  # type: ignore[arg-type]

    monkeypatch.setattr(render, "_text_centered", spy)
    return seen


@pytest.mark.parametrize(
    ("board", "rank", "division"),
    [("medium", 2, "Medium division"), ("senior", 1, "Senior"), ("medium", 5, "Medium division")],
)
def test_podium_division_line_is_1_3_times_larger_and_stays_in_its_box(
    monkeypatch: pytest.MonkeyPatch, board: str, rank: int, division: str
) -> None:
    """At 52 px it read about 11 px on a 280 px print; 1.3 times is 68 px (about 16 px there)."""
    seen = _drawn(monkeypatch)
    render_podium_print("Biscuit", "Dog 5K, Nov 27 to Dec 3", board, rank, 2024)
    sizes = {text: size for text, size, _ in seen}
    assert sizes[division] >= 68
    assert sizes["Dog 5K, Nov 27 to Dec 3"] >= 68
    boxes = sorted((box for _, _, box in seen), key=lambda b: b[1])
    for left, top, right, bottom in boxes:
        assert left >= 40 and right <= 1160 and top >= 0 and bottom <= 1170
    for upper, lower in zip(boxes, boxes[1:], strict=False):
        assert upper[3] < lower[1]  # no two lines overlap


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


def _boxes(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, int, int, int, int]]:
    """Records every centred text as (text, left, top, right, bottom) from its real bbox."""
    from paw_medals.rewards import render

    seen: list[tuple[str, int, int, int, int]] = []
    real = render._text_centered

    def spy(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, font: object, fill: str) -> None:
        x = cx - render._width(draw, text, font) // 2  # type: ignore[arg-type]
        left, top, right, bottom = draw.textbbox((x, y), text, font=font)  # type: ignore[arg-type]
        seen.append((text, int(left), int(top), int(right), int(bottom)))
        real(draw, cx, y, text, font, fill)  # type: ignore[arg-type]

    monkeypatch.setattr(render, "_text_centered", spy)
    return seen


ART_BOXES = [(40, 450, 360, 770), (840, 450, 1160, 770)]


@pytest.mark.parametrize(
    "name",
    ["Biscuit", "Sir Waggington Woofs", "W" * 20, "W" * 40, "M" * 60],  # floor 28 and truncation
)
def test_card_text_never_overlaps_the_art(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    seen = _boxes(monkeypatch)
    render_reward_card(
        name, "The Great Coast Path Challenge Of Doom", "1000 miles", date(2026, 9, 30)
    )
    assert len(seen) == 5
    for text, left, top, right, bottom in seen:
        assert left >= 0 and right <= 1200, text
        for x0, y0, x1, y1 in ART_BOXES:
            overlaps = left < x1 and right > x0 and top < y1 and bottom > y0
            assert not overlaps, (text, (left, top, right, bottom))
    # Name, "Finisher" and the title sit wholly above the art row.
    for text, _, _, _, bottom in seen[:3]:
        assert bottom <= 450, text


def test_caveat_caption_is_really_bold() -> None:
    from paw_medals.rewards.render import BOLD, REGULAR, load_font

    bold, regular = load_font("Caveat", 96, BOLD), load_font("Caveat", 96, REGULAR)
    assert [a["name"] for a in bold.get_variation_axes()] == [b"Weight"]  # type: ignore[union-attr]

    def ink_and_width(font: object) -> tuple[int, int]:
        img = Image.new("L", (1000, 220), 0)
        draw = ImageDraw.Draw(img)
        draw.text((10, 10), "Biscuit, Dog 5K!", font=font, fill=255)  # type: ignore[arg-type]
        return sum(img.histogram()[128:]), draw.textbbox((0, 0), "Biscuit, Dog 5K!", font=font)[2]  # type: ignore[arg-type]

    (b_ink, b_w), (r_ink, r_w) = ink_and_width(bold), ink_and_width(regular)
    assert b_ink > r_ink * 1.3
    assert b_w > r_w


def test_fit_caption_shrinks_in_fine_steps() -> None:
    draw = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    text = "Dog 5K, Nov 27 to Dec 3, Medium division"
    _, font = fit_caption(draw, text, 1040, 80, "Inter", REGULAR_WEIGHT)
    left, _, right, _ = draw.textbbox((0, 0), text, font=font)
    assert right - left <= 1040
    wider = load_font("Inter", font.size + 1, REGULAR_WEIGHT)  # type: ignore[union-attr]
    assert draw.textbbox((0, 0), text, font=wider)[2] > 1040  # one px larger would not fit


def test_wheel_config_covers_the_art_fonts_and_selfies() -> None:
    """Cheap and never skipped: hatch packages src/paw_medals and the files sit under it."""
    import tomllib
    from pathlib import Path

    root = Path(__file__).resolve().parents[2]
    config = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))
    assert config["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"] == ["src/paw_medals"]
    package = root / "src" / "paw_medals"
    for name in ("medal-on-navy", "charm-on-navy", "podium-1-on-navy"):
        assert (package / "rewards" / "assets" / "art" / f"{name}.png").is_file()
    assert (package / "rewards" / "assets" / "Inter.ttf").is_file()
    assert (package / "seed" / "selfies" / "walk-1.png").is_file()


NETWORK_HINTS = ("network", "dns", "resolve", "connect", "offline", "download", "timed out")


def test_art_ships_in_wheel(tmp_path: Path) -> None:
    import os
    import shutil
    import subprocess
    import zipfile

    root = Path(__file__).resolve().parents[2]
    uv_bin = os.environ.get("UV") or shutil.which("uv")  # `uv run` exports UV
    if not uv_bin:
        pytest.skip("uv is not reachable from this interpreter")
    done = subprocess.run(  # noqa: S603
        [uv_bin, "build", "--wheel", "--offline", "-o", str(tmp_path)],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    if done.returncode != 0:
        if any(hint in done.stderr.lower() for hint in NETWORK_HINTS):
            pytest.skip(f"wheel build needs the network: {done.stderr[-200:]}")
        pytest.fail(f"wheel build failed: {done.stderr[-500:]}")
    wheel = next(tmp_path.glob("*.whl"))
    with zipfile.ZipFile(wheel) as z:
        names = set(z.namelist())
    for name in ("medal-on-navy", "charm-on-navy", "podium-1-on-navy"):
        assert f"paw_medals/rewards/assets/art/{name}.png" in names
    assert "paw_medals/rewards/assets/Inter.ttf" in names
    assert "paw_medals/seed/selfies/walk-1.png" in names
