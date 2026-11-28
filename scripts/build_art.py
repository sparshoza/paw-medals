"""Build the app's art from the SVG sources in art/.

    python scripts/build_art.py              validate, then build drawings.ts and rasters
    python scripts/build_art.py --check      exit 1 and list anything stale (never starts Chrome)
    python scripts/build_art.py --only svg   or ts, or png: run one stage

Rasters are rendered with a locally installed headless Chrome (CHROME env var, else Chrome or Edge
in their usual places).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess  # noqa: S404
import sys
import tempfile
import xml.etree.ElementTree as ET  # noqa: S405
from pathlib import Path
from typing import NamedTuple

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art"
DRAWINGS_TS = ROOT / "mobile" / "src" / "art" / "drawings.ts"
MANIFEST = ART / "manifest.json"

ALLOWED_ELEMENTS = frozenset(
    {"svg", "title", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"}
)
_PALETTE = (
    "#1C1F3B #F4F6FC #FFFFFF #3657E8 #2C48C9 #FFA63D #C8402B #FFD27A #FFC27A #2A2F55 "
    "#E4E8F7 #A9B2C8 #4A4E73 #C9CFE6 #7C82A8 #EEF1FF "
    "#F0C896 #D08B45 #9A5B2E #6B3F26 #F3C7A2 #C98B5E #8A5536 #BC6C3C"
)
ALLOWED_COLOURS: frozenset[str] = frozenset(_PALETTE.upper().split())
BANNED_ATTRIBUTES = frozenset({"id", "style", "filter", "mask", "clip-path", "href"})
ROOT_ONLY_ATTRIBUTE = "data-patch"


class Raster(NamedTuple):
    """One PNG render. `src` is relative to art/; `background` None means transparent."""

    src: str
    outs: list[Path]
    width: int
    height: int
    background: str | None


_SELFIE_BACKGROUNDS = {1: "#3657E8", 2: "#FFA63D", 3: "#EEF1FF", 4: "#2C48C9", 5: "#FFD27A"}

RASTERS: list[Raster] = [
    Raster(
        f"selfies/walk-{n}.svg",
        [
            ROOT / "mobile" / "assets" / "demo-selfies" / f"walk-{n}.png",
            ROOT / "src" / "paw_medals" / "seed" / "selfies" / f"walk-{n}.png",
        ],
        480,
        480,
        bg,
    )
    for n, bg in _SELFIE_BACKGROUNDS.items()
]

_ASSETS = ROOT / "mobile" / "assets"
_COBALT = "#3657E8"
RASTERS += [
    Raster("brand/icon.svg", [_ASSETS / "icon.png"], 1024, 1024, _COBALT),
    Raster(
        "brand/adaptive-foreground.svg",
        [_ASSETS / "android-icon-foreground.png"],
        1024,
        1024,
        None,
    ),
    Raster(
        "brand/adaptive-background.svg",
        [_ASSETS / "android-icon-background.png"],
        1024,
        1024,
        _COBALT,
    ),
    Raster(
        "brand/adaptive-monochrome.svg",
        [_ASSETS / "android-icon-monochrome.png"],
        1024,
        1024,
        None,
    ),
    Raster("brand/splash.svg", [_ASSETS / "splash-icon.png"], 1024, 1024, None),
    # Transparent so the favicon's rounded corners stay transparent.
    Raster("brand/favicon.svg", [_ASSETS / "favicon.png"], 48, 48, None),
]

# Art the server-rendered prints paste (rewards/render.py), at the size the print uses.
_PRINT_ART = ROOT / "src" / "paw_medals" / "rewards" / "assets" / "art"
RASTERS += [
    Raster(f"rewards/{name}.svg", [_PRINT_ART / f"{name}.png"], size, size, None)
    for name, size in (
        ("medal-on-navy", 320),
        ("charm-on-navy", 320),
        ("podium-1-on-navy", 520),
        ("podium-2-on-navy", 520),
        ("podium-3-on-navy", 520),
    )
]


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def validate_svg(text: str, name: str) -> list[str]:
    """Problems with one SVG source; an empty list means it is valid."""
    try:
        root = ET.fromstring(text)  # noqa: S314
    except ET.ParseError as exc:
        return [f"{name}: not well-formed XML ({exc})"]
    problems: list[str] = []
    if _local(root.tag) != "svg":
        problems.append(f"{name}: root element must be svg")
    if "viewBox" not in root.attrib:
        problems.append(f"{name}: root is missing viewBox")
    if not any(_local(e.tag) == "title" and (e.text or "").strip() for e in root):
        problems.append(f"{name}: missing a <title> child of the root")
    patch = root.attrib.get(ROOT_ONLY_ATTRIBUTE)
    if patch is not None and not re.fullmatch(r"\s*(-?\d+(\.\d+)?\s+){3}-?\d+(\.\d+)?\s*", patch):
        problems.append(f"{name}: data-patch must be four numbers 'cx cy rx ry'")
    for el in root.iter():
        tag = _local(el.tag)
        if tag not in ALLOWED_ELEMENTS:
            problems.append(f"{name}: element <{tag}> is not allowed")
        for attr, value in el.attrib.items():
            a = _local(attr)
            if a in BANNED_ATTRIBUTES:
                problems.append(f"{name}: attribute {a} is not allowed on <{tag}>")
            elif a.startswith("on"):
                problems.append(f"{name}: event attribute {a} is not allowed on <{tag}>")
            elif a.startswith("data-") and not (el is root and a == ROOT_ONLY_ATTRIBUTE):
                problems.append(f"{name}: attribute {a} is not allowed on <{tag}>")
            elif a in {"fill", "stroke"}:
                v = value.strip()
                if v.lower() != "none" and v.upper() not in ALLOWED_COLOURS:
                    problems.append(f"{name}: colour {v.lower()} on <{tag}> is not in the palette")
    return problems


def source_files() -> list[Path]:
    return sorted(ART.rglob("*.svg"))


def _rel(path: Path) -> str:
    return path.relative_to(ART).as_posix()


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def source_hashes() -> dict[str, str]:
    return {_rel(f): _sha(f.read_bytes()) for f in source_files()}


def _drawing_name(path: Path) -> str:
    return _rel(path).removesuffix(".svg")


# Folders the app draws through SvgXml. selfies/ become PNGs; medal-glyph files are JSX.
APP_FOLDERS = ("dogs", "rewards")
JSX_ONLY_PREFIX = "medal-glyph"


def in_drawings(name: str) -> bool:
    """Whether a drawing name (like "rewards/medal") belongs in drawings.ts."""
    folder, _, leaf = name.partition("/")
    return folder in APP_FOLDERS and not leaf.startswith(JSX_ONLY_PREFIX)


def _strip_for_app(text: str) -> str:
    text = re.sub(r"<\?xml.*?\?>", "", text, flags=re.S)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"<title>.*?</title>", "", text, flags=re.S)
    text = re.sub(r'\sdata-patch="[^"]*"', "", text)
    text = re.sub(r">\s+<", "><", text)
    return text.strip()


def _patch(text: str) -> list[str] | None:
    m = re.search(r'data-patch="([^"]*)"', text)
    return m.group(1).split() if m else None


def render_drawings_ts() -> str:
    drawings: dict[str, str] = {}
    patches: dict[str, list[str]] = {}
    for f in source_files():
        text = f.read_text(encoding="utf-8")
        name = _drawing_name(f)
        if not in_drawings(name):
            continue
        drawings[name] = _strip_for_app(text)
        patch = _patch(text)
        if patch is not None:
            patches[name] = patch
    lines = [
        "// Generated by scripts/build_art.py from the SVGs in art/. Do not edit.",
        "",
        "export const DRAWINGS = {",
    ]
    lines += [f"  {json.dumps(k)}: {json.dumps(drawings[k])}," for k in sorted(drawings)]
    lines += ["} as const;", "", "export type DrawingName = keyof typeof DRAWINGS;", ""]
    lines.append("/** Ground patch under a dog: centre x, centre y, radius x, radius y. */")
    lines.append("export const DOG_PATCH: Record<string, [number, number, number, number]> = {")
    for k in sorted(patches):
        lines.append(f"  {json.dumps(k)}: [{', '.join(patches[k])}],")
    lines += ["};", ""]
    return "\n".join(lines)


def _load_manifest() -> dict[str, dict[str, str]]:
    if not MANIFEST.exists():
        return {"sources": {}, "rasters": {}}
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    return {"sources": data.get("sources", {}), "rasters": data.get("rasters", {})}


def _write_text(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8", newline="\n")


def _out_key(out: Path) -> str:
    resolved = out.resolve()
    return (
        resolved.relative_to(ROOT).as_posix()
        if resolved.is_relative_to(ROOT)
        else resolved.as_posix()
    )


def find_chrome() -> str | None:
    env = os.environ.get("CHROME")
    if env and Path(env).exists():
        return env
    for candidate in (
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ):
        if Path(candidate).exists():
            return candidate
    for name in ("google-chrome", "chromium", "chrome", "msedge"):
        found = shutil.which(name)
        if found:
            return found
    return None


def rasterise(raster: Raster) -> None:
    """Render raster.src with headless Chrome to every path in raster.outs."""
    chrome = find_chrome()
    if chrome is None:
        raise SystemExit("No Chrome or Edge found: set the CHROME environment variable.")
    w, h = raster.width, raster.height
    k = max(4, math.ceil(512 / min(w, h)))
    big_w, big_h = w * k, h * k
    svg = (ART / raster.src).read_text(encoding="utf-8")
    svg = re.sub(r"<svg\b", f'<svg width="{big_w}" height="{big_h}"', svg, count=1)
    bg = "#" + raster.background.lstrip("#") if raster.background else "transparent"
    page = (
        "<!doctype html><html><head><meta charset='utf-8'><style>"
        f"html,body{{margin:0;padding:0;background:{bg};overflow:hidden}}svg{{display:block}}"
        f"</style></head><body>{svg}</body></html>"
    )
    with tempfile.TemporaryDirectory() as tmp:
        html = Path(tmp) / "page.html"
        shot = Path(tmp) / "shot.png"
        html.write_text(page, encoding="utf-8")
        cmd = [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            f"--window-size={big_w},{big_h}",
            f"--screenshot={shot}",
            f"--user-data-dir={Path(tmp) / 'profile'}",
        ]
        if raster.background is None:
            cmd.append("--default-background-color=00000000")
        cmd.append(html.as_uri())
        subprocess.run(cmd, check=True, capture_output=True, timeout=120)  # noqa: S603
        if not shot.exists():
            raise SystemExit(f"Chrome produced no screenshot for {raster.src}")
        with Image.open(shot) as raw:
            mode = "RGBA" if raster.background is None else "RGB"
            im = raw.convert(mode).crop((0, 0, big_w, big_h))
            im = im.resize((w, h), Image.Resampling.LANCZOS)
            for out in raster.outs:
                out.parent.mkdir(parents=True, exist_ok=True)
                im.save(out, format="PNG")


def raster_stamp(raster: Raster, src_hash: str) -> str:
    """What an output was built from: source hash, declared size and background."""
    parts = [src_hash, str(raster.width), str(raster.height), raster.background or "transparent"]
    return _sha("|".join(parts).encode("utf-8"))


def raster_problem(
    raster: Raster, out: Path, manifest: dict[str, dict[str, str]], hashes: dict[str, str]
) -> str | None:
    """Why one raster output is not current (missing, stale or wrong size), else None."""
    key = _out_key(out)
    src_hash = hashes.get(raster.src)
    if src_hash is None:
        return f"{key}: source {raster.src} does not exist"
    if not out.exists():
        return f"{key} is missing"
    with Image.open(out) as im:
        if im.size != (raster.width, raster.height):
            return f"{key} is {im.size[0]}x{im.size[1]}, expected {raster.width}x{raster.height}"
    if manifest["rasters"].get(key) != raster_stamp(raster, src_hash):
        return f"{key} is stale: run scripts/build_art.py"
    return None


def check() -> list[str]:
    """Everything stale or invalid, without starting Chrome."""
    problems: list[str] = []
    hashes = source_hashes()
    for f in source_files():
        problems += validate_svg(f.read_text(encoding="utf-8"), _rel(f))
    manifest = _load_manifest()
    if manifest["sources"] != hashes:
        problems.append("art/manifest.json sources are stale: run scripts/build_art.py")
    expected = render_drawings_ts().encode("utf-8")
    if not DRAWINGS_TS.exists() or DRAWINGS_TS.read_bytes() != expected:
        problems.append("mobile/src/art/drawings.ts is stale: run scripts/build_art.py")
    for r in RASTERS:
        for out in r.outs:
            problem = raster_problem(r, out, manifest, hashes)
            if problem:
                problems.append(problem)
    return problems


def build(only: str | None) -> int:
    bad: list[str] = []
    for f in source_files():
        bad += validate_svg(f.read_text(encoding="utf-8"), _rel(f))
    if bad:
        print("\n".join(bad), file=sys.stderr)
        return 1
    manifest = _load_manifest()
    hashes = source_hashes()
    if only in (None, "svg"):
        manifest["sources"] = hashes
        print(f"validated {len(hashes)} SVGs")
    if only in (None, "ts"):
        _write_text(DRAWINGS_TS, render_drawings_ts())
        print(f"wrote {_out_key(DRAWINGS_TS)}")
    if only in (None, "png"):
        for r in RASTERS:
            if any(raster_problem(r, o, manifest, hashes) for o in r.outs):
                rasterise(r)
                print(f"rendered {', '.join(_out_key(o) for o in r.outs)}")
            for o in r.outs:
                manifest["rasters"][_out_key(o)] = raster_stamp(r, hashes[r.src])
    _write_text(MANIFEST, json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--only", choices=["svg", "ts", "png"])
    args = parser.parse_args()
    if args.check:
        problems = check()
        if problems:
            print("\n".join(problems), file=sys.stderr)
            return 1
        print("art is up to date")
        return 0
    return build(args.only)


if __name__ == "__main__":
    sys.exit(main())
