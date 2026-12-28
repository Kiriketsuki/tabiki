"""Prove reproducibility, coverage, kerning, mark placement and alternate shapes."""

import argparse
import hashlib
import io
import json
import math
import re
import unicodedata
from pathlib import Path
from xml.etree import ElementTree

import uharfbuzz as hb
from fontTools.misc.bezierTools import cubicPointAtT, quadraticPointAtT
from fontTools.pens.recordingPen import DecomposingRecordingPen, RecordingPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont

import build


def check_marks():
    """Check the single path that the map draws around a 24 px stop."""
    folder = build.ROOT / "src" / "assets" / "pen"
    sizes = {}
    for name in ("ring", "arrow", "tick", "underline", "booked", "stub", "tape"):
        path = folder / f"{name}.svg"
        sizes[name] = path.stat().st_size
        svg = ElementTree.parse(path).getroot()
        paths = svg.findall("{http://www.w3.org/2000/svg}path")
        assert paths and len(paths) == len(svg), name
        for stroke in paths:
            assert not re.search(r"\.\d{3,}", stroke.attrib["d"]), name
        if name == "booked":
            assert svg.get("fill") == "none" and svg.get("preserveAspectRatio") == "none"
            assert all("Z" not in p.attrib["d"].upper() for p in paths)
        if name == "ring":
            assert len(paths) == 1 and svg.get("viewBox") == "0 0 40 40"
            pen = RecordingPen()
            parse_path(paths[0].attrib["d"], pen)
            for command, args in pen.value:
                if command == "moveTo":
                    start = args[0]
                elif command in ("curveTo", "qCurveTo"):
                    at = cubicPointAtT if command == "curveTo" else quadraticPointAtT
                    for n in range(101):
                        x, y = at(start, *args, n / 100)
                        assert 0 < x < 40 and 0 < y < 40
                        assert math.hypot(x - 20, y - 20) >= 14
                    start = args[-1]
                else:
                    assert command == "closePath"
    return sum(sizes.values())


def verify(content, trip=None, rebuild=True):
    if rebuild:
        assert build.build() == content, "Rebuilding the WOFF2 changed its bytes"
    assert content[:4] == b"wOF2" and len(content) <= 60_000
    marks = check_marks()
    style = (build.ROOT / "src" / "styles" / "tabiki-hand.css").stat().st_size
    total = len(content) + marks + style
    assert total <= 60_000, total
    tt = TTFont(io.BytesIO(content))
    assert tt["name"].getDebugName(1) == "Tabiki Hand"
    assert tt["head"].unitsPerEm == 1000
    assert (tt["hhea"].ascent, tt["hhea"].descent, tt["hhea"].lineGap) == (1030, -380, 0)
    tt.flavor = None
    plain = io.BytesIO()
    tt.save(plain)
    hand = hb.Font(hb.Face(plain.getvalue()))
    order = tt.getGlyphOrder()
    outlines = tt.getGlyphSet()
    cmap = tt.getBestCmap()
    cache = {}

    def shape(word, **features):
        buf = hb.Buffer()
        buf.add_str(word)
        buf.guess_segment_properties()
        hb.shape(hand, buf, features)
        return [(order[g.codepoint], p.x_advance, p.x_offset, p.y_offset)
                for g, p in zip(buf.glyph_infos, buf.glyph_positions)]

    def drawing(key):
        if key not in cache:
            pen = DecomposingRecordingPen(outlines)
            outlines[key].draw(pen)
            cache[key] = pen.value
        return cache[key]

    def width(word, size, **features):
        return round(sum(p[1] for p in shape(word, **features)) * size / 1000, 3)

    for code in [*range(32, 127), *range(160, 384)]:
        assert code in cmap, f"Missing U+{code:04X}"
    for code, key in cmap.items():
        if not chr(code).isspace():
            assert drawing(key), f"Blank glyph U+{code:04X}"
    bounds = [(tt["glyf"][g].yMin, tt["glyf"][g].yMax, g) for g in order if tt["glyf"][g].numberOfContours]
    hi = max(bounds, key=lambda x: x[1])
    lo = min(bounds)
    assert hi[1] <= 1030 and lo[0] >= -380, (lo, hi)

    adjacent_pairs = 0
    for code in cmap:
        if not chr(code).isalnum():
            continue
        run = shape(chr(code) * 4)
        assert len(run) == 4, (chr(code), run)
        for a, b in zip(run, run[1:]):
            assert drawing(a[0]) != drawing(b[0]), (chr(code), a, b)
            adjacent_pairs += 1
    examples = {}
    for text in ["letters", "coffee", "Mississippi", "Portugal Sample", "São Jorge", "Quinta da Regaleira"]:
        names = [g[0] for g in shape(text)]
        assert ".notdef" not in names
        for i, (a, b) in enumerate(zip(text, text[1:])):
            if a == b:
                assert drawing(names[i]) != drawing(names[i + 1]), (text, i, a)
        examples[text] = names
    accented = 0
    for ch, base, mark in build.accents():
        nfd = unicodedata.normalize("NFD", ch)
        assert shape(ch) == shape(nfd), (ch, nfd)
        glyph = tt["glyf"][cmap[ord(ch)]]
        assert glyph.isComposite() and len(glyph.components) == 2, ch
        assert glyph.components[0].glyphName == cmap[ord(base)]
        accent = glyph.components[1]
        if ch in "ďĽľť":
            assert accent.glyphName == "caron.side" and accent.y > 0
        elif ch == "ģ":
            assert accent.glyphName == "comma.above" and accent.y > 0
        elif ch in "ĶķĻļŅņŖŗ":
            assert accent.glyphName == cmap[0x0326] and accent.y < 0
        else:
            assert accent.glyphName == cmap[ord(mark)]
        accented += 1
    for syllable in ["m\u0308", "p\u0301", "b\u0326"]:
        run = shape(syllable)
        assert len(run) == 2 and run[1][1] == 0 and abs(run[1][3]) > 20, (syllable, run)
    for pair in ("To", "Ta", "Av", "Fo", "r.", "7."):
        assert width(pair, 1000) < width(pair, 1000, kern=False), pair
    # The fallback must receive the complete run in these scripts.
    for script in ("東京駅", "ลิสบอน", "لشبونة"):
        assert all(ord(c) not in cmap for c in script)
    labels = []
    days = []
    if trip is not None:
        for file in sorted(trip.glob("*.trkip")):
            raw = file.read_text(encoding="utf8")
            labels += re.findall(r"(?m)^\s*(?:title|name|note):\s*'([^']+)'", raw)
            if file.name.startswith("day-"):
                days += re.findall(r"(?m)^title:\s*'([^']+)'", raw)
        assert len(days) == 7 and len(labels) >= 80
        for text in labels:
            assert all(g[0] != ".notdef" for g in shape(text)), text
        assert max(width(text, 17) for text in days) <= 168
    title = width("Portugal Sample", 32)
    assert title <= 232, title
    return {
        "family": tt["name"].getDebugName(1), "bytes": len(content),
        "sha256": hashlib.sha256(content).hexdigest(), "rebuilt": rebuild,
        "codepoints": len(cmap), "glyphs": len(order), "accented": accented,
        "marks_bytes": marks, "css_bytes": style, "runtime_bytes": total,
        "alternate_pairs": adjacent_pairs, "fixture_labels": len(labels),
        "title_32px": title, "days_17px": {t: width(t, 17) for t in days},
        "vertical_limits": [lo, hi], "shaping": examples,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", type=Path, default=build.OUTPUT)
    parser.add_argument("--trip", type=Path, default=build.ROOT / "tests" / "fixtures" / "portugal-sample")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    data = verify(args.font.read_bytes(), trip=args.trip)
    if args.report:
        args.report.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf8")
    print(json.dumps(data, ensure_ascii=False))
