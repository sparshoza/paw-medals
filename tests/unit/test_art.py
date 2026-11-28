import importlib.util
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("build_art", ROOT / "scripts" / "build_art.py")
assert _spec and _spec.loader
build_art = importlib.util.module_from_spec(_spec)
sys.modules["build_art"] = build_art
_spec.loader.exec_module(build_art)

GOOD = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>A dog</title>'
    '<path d="M0 0 L5 5" fill="#1C1F3B" stroke="none"/></svg>'
)


def test_every_svg_in_art_is_valid() -> None:
    files = sorted((ROOT / "art").rglob("*.svg"))
    assert files
    for f in files:
        assert build_art.validate_svg(f.read_text(encoding="utf-8"), f.name) == [], f.name


def test_good_svg_is_valid() -> None:
    assert build_art.validate_svg(GOOD, "good.svg") == []


@pytest.mark.parametrize(
    ("snippet", "needle"),
    [
        ("<linearGradient/>", "lineargradient"),
        ("<style>a{}</style>", "style"),
        ('<path d="M0 0" filter="url(#f)"/>', "filter"),
        ('<path d="M0 0" id="a"/>', "id"),
        ("<text>hi</text>", "text"),
        ('<path d="M0 0" fill="#7B61FF"/>', "#7b61ff"),
    ],
)
def test_validate_rejects_banned_markup(snippet: str, needle: str) -> None:
    text = GOOD.replace("</svg>", snippet + "</svg>")
    problems = build_art.validate_svg(text, "bad.svg")
    assert problems
    assert any(needle in p.lower() for p in problems), problems


def test_validate_requires_viewbox_and_title() -> None:
    assert build_art.validate_svg(GOOD.replace(' viewBox="0 0 10 10"', ""), "x.svg")
    assert build_art.validate_svg(GOOD.replace("<title>A dog</title>", ""), "x.svg")


def test_validate_allows_only_data_patch_on_root() -> None:
    assert (
        build_art.validate_svg(GOOD.replace("<svg ", '<svg data-patch="1 2 3 4" '), "x.svg") == []
    )
    assert build_art.validate_svg(GOOD.replace("<svg ", '<svg data-other="1" '), "x.svg")


def test_drawings_ts_matches_art() -> None:
    committed = (ROOT / "mobile" / "src" / "art" / "drawings.ts").read_text(encoding="utf-8")
    assert build_art.render_drawings_ts() == committed


def test_drawings_ts_strips_title_and_patch() -> None:
    ts = build_art.render_drawings_ts()
    assert "<title>" not in ts
    assert "data-patch" not in ts
    assert '"dogs/medium"' in ts
    assert "DOG_PATCH" in ts
    assert "\r" not in ts


def test_no_em_dash_in_art() -> None:
    for f in (ROOT / "art").rglob("*"):
        if f.is_file() and f.suffix in {".svg", ".md", ".json"}:
            assert "\u2014" not in f.read_text(encoding="utf-8"), f


def test_manifest_is_current() -> None:
    assert build_art.check() == []


def test_rasters_have_exact_size_and_alpha() -> None:
    for r in build_art.RASTERS:
        for out in r.outs:
            assert out.exists(), out
            with Image.open(out) as im:
                assert im.size == (r.width, r.height), out
                if r.background is None:
                    assert im.mode == "RGBA"
                    assert im.getpixel((0, 0))[3] == 0  # type: ignore[index]
                else:
                    assert im.mode == "RGB"


def test_rasteriser_renders_one_svg(tmp_path: Path) -> None:
    if build_art.find_chrome() is None:
        pytest.skip("no Chrome or Edge binary")
    out = tmp_path / "dog.png"
    r = build_art.Raster("dogs/medium.svg", [out], 96, 64, None)
    build_art.rasterise(r)
    with Image.open(out) as im:
        assert im.size == (96, 64)
        assert im.mode == "RGBA"
        assert im.getpixel((0, 0))[3] == 0  # type: ignore[index]
        assert im.getchannel("A").getextrema()[1] > 0


def test_changed_raster_size_is_stale_and_rebuilt(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    out = tmp_path / "dog.png"
    monkeypatch.setattr(build_art, "MANIFEST", tmp_path / "manifest.json")
    monkeypatch.setattr(build_art, "DRAWINGS_TS", tmp_path / "drawings.ts")
    monkeypatch.setattr(
        build_art, "RASTERS", [build_art.Raster("dogs/medium.svg", [out], 96, 64, None)]
    )
    if build_art.find_chrome() is None:
        pytest.skip("no Chrome or Edge binary")
    assert build_art.build(None) == 0
    assert build_art.check() == []
    # Same SVG, same file on disk, but the declared size changed: stale, and build repairs it.
    monkeypatch.setattr(
        build_art, "RASTERS", [build_art.Raster("dogs/medium.svg", [out], 80, 80, None)]
    )
    assert any("dog.png" in p for p in build_art.check())
    assert build_art.build(None) == 0
    assert build_art.check() == []
    with Image.open(out) as im:
        assert im.size == (80, 80)
    # A changed background alone (size equal) is stale too.
    monkeypatch.setattr(
        build_art, "RASTERS", [build_art.Raster("dogs/medium.svg", [out], 80, 80, "FFFFFF")]
    )
    assert any("stale" in p for p in build_art.check())
    assert build_art.build(None) == 0
    with Image.open(out) as im:
        assert im.mode == "RGB"


def test_walk_5_has_a_marigold_ground() -> None:
    assert build_art._SELFIE_BACKGROUNDS[5] == "#FFD27A"


def test_selfie_rasters_pair() -> None:
    manifest = build_art._load_manifest()
    for n in range(1, 6):
        paths = [
            ROOT / "mobile" / "assets" / "demo-selfies" / f"walk-{n}.png",
            ROOT / "src" / "paw_medals" / "seed" / "selfies" / f"walk-{n}.png",
        ]
        assert paths[0].read_bytes() == paths[1].read_bytes()
        for p in paths:
            with Image.open(p) as im:
                assert im.mode == "RGB"
                assert im.size == (480, 480)
        matching = [r for r in build_art.RASTERS if r.src == f"selfies/walk-{n}.svg"]
        assert len(matching) == 1
        assert sorted(matching[0].outs) == sorted(paths)
        assert (matching[0].width, matching[0].height) == (480, 480)
        for p in paths:
            assert build_art._out_key(p) in manifest["rasters"]


def test_on_navy_variants_have_white_keyline() -> None:
    twins = sorted((ROOT / "art" / "rewards").glob("*-on-navy.svg"))
    assert len(twins) == 8
    for f in twins:
        root = ET.fromstring(f.read_text(encoding="utf-8"))  # noqa: S314
        first = next(el for el in root if el.tag.rsplit("}", 1)[-1] == "g")
        assert first.attrib.get("stroke") == "#FFFFFF", f.name
        # the plain twin exists too
        assert (f.parent / f.name.replace("-on-navy", "")).exists(), f.name


def test_drawings_ts_carries_only_folders_rendered_through_svgxml() -> None:
    ts = build_art.render_drawings_ts()
    assert '"rewards/medal"' in ts
    assert '"rewards/medal-on-navy"' in ts
    assert '"dogs/medium"' in ts
    assert '"selfies/' not in ts
    assert "medal-glyph" not in ts
    assert build_art.in_drawings("dogs/small") is True
    assert build_art.in_drawings("rewards/charm") is True
    assert build_art.in_drawings("rewards/medal-glyph") is False
    assert build_art.in_drawings("rewards/medal-glyph-finished-on-navy") is False
    assert build_art.in_drawings("selfies/walk-1") is False
    assert build_art.in_drawings("brand/logo") is False


def test_bronze_is_in_the_palette() -> None:
    assert "#BC6C3C" in build_art.ALLOWED_COLOURS


ASSETS = ROOT / "mobile" / "assets"
# SHA-256 of the Expo template icons these assets replaced.
EXPO_TEMPLATE_HASHES = {
    "android-icon-background.png": "fb139c2dee362ebf2070e23b96da6fc0d43f8492de38b8af1fd7223e19b5861d",  # noqa: E501
    "android-icon-foreground.png": "9e3d0315a33c6799de601dd34cd8bf8cc3a8d16f3bf75592baec2ceb7240b391",  # noqa: E501
    "android-icon-monochrome.png": "6371fc2c12e33ad2215a86c281db3d682a81bebe7c957a842c13b8bf00cceb83",  # noqa: E501
    "favicon.png": "a4e030697a7571b3e95d31860e4da55d2f98e5e861e2b55e414f45a8556828ba",  # noqa: E501
    "icon.png": "119462bb78eb240a65c869fc067ee599639b3cb5a41953f25c07b17d2a8c7e0f",  # noqa: E501
    "splash-icon.png": "5f4c0a732b6325bf4071d9124d2ae67e037cb24fcc9c482ef82bea742109a3b8",  # noqa: E501
}
BRAND_SIZES = {
    "icon.png": 1024,
    "android-icon-foreground.png": 1024,
    "android-icon-background.png": 1024,
    "android-icon-monochrome.png": 1024,
    "splash-icon.png": 1024,
    "favicon.png": 48,
}


def test_brand_assets() -> None:
    import hashlib
    import json

    for name, size in BRAND_SIZES.items():
        path = ASSETS / name
        assert path.exists(), name
        with Image.open(path) as im:
            assert im.size == (size, size), name
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert digest != EXPO_TEMPLATE_HASHES[name], f"{name} is still the Expo template"
    expo = json.loads((ROOT / "mobile" / "app.json").read_text(encoding="utf-8"))["expo"]
    adaptive = expo["android"]["adaptiveIcon"]
    assert adaptive["backgroundColor"] == "#3657E8"
    assert adaptive["foregroundImage"] == "./assets/android-icon-foreground.png"
    assert adaptive["backgroundImage"] == "./assets/android-icon-background.png"
    assert adaptive["monochromeImage"] == "./assets/android-icon-monochrome.png"
    assert expo["icon"] == "./assets/icon.png"
    assert expo["web"]["favicon"] == "./assets/favicon.png"
    splash = [p for p in expo["plugins"] if isinstance(p, list) and p[0] == "expo-splash-screen"]
    assert splash, "expo-splash-screen plugin missing"
    assert splash[0][1]["image"] == "./assets/splash-icon.png"
    assert splash[0][1]["backgroundColor"] == "#1C1F3B"
    assert splash[0][1]["imageWidth"] == 200


def test_brand_rasters_come_from_brand_svgs() -> None:
    by_out = {o.name: r for r in build_art.RASTERS for o in r.outs}
    for name in BRAND_SIZES:
        assert name in by_out, name
        assert by_out[name].src.startswith("brand/")
    assert by_out["android-icon-background.png"].background == "#3657E8"
    assert by_out["icon.png"].background == "#3657E8"
    assert by_out["android-icon-foreground.png"].background is None
    assert by_out["android-icon-monochrome.png"].background is None
    assert by_out["splash-icon.png"].background is None
    assert by_out["favicon.png"].background is None  # rounded corners stay transparent
    assert build_art.in_drawings("brand/icon") is False


def test_adaptive_foreground_sits_in_the_android_safe_zone() -> None:
    with Image.open(ASSETS / "android-icon-foreground.png") as im:
        assert im.mode == "RGBA"
        alpha = im.getchannel("A")
        w, h = im.size
        cx, cy, radius = w / 2, h / 2, 676 / 2
        px = alpha.load()
        assert px is not None
        outside = 0
        inside = 0
        for y in range(h):
            for x in range(w):
                if px[x, y] > 0:
                    if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > radius**2:
                        outside += 1
                    else:
                        inside += 1
        assert inside > 0, "foreground is empty"
        assert outside == 0, f"{outside} visible pixels fall outside the 676 px safe circle"
