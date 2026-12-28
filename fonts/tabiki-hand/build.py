"""Build Tabiki Hand from the original pen paths. No installed fonts are read."""

import argparse
import io
import unicodedata as unicode
from pathlib import Path

from fontTools.agl import UV2AGL
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from pen import draw, outline
from signs import ACCENTS, OTHER_LETTERS, SIGNS
from strokes import ALTERNATES, BASE, CLOSE, ENDINGS

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "fonts" / "tabiki-hand.woff2"
FAMILY = "Tabiki Hand"
NIB_RADIUS = 3.94
TRACKING = 17
ASCENT, DESCENT = 1030, -380
LETTERS = {**BASE, **OTHER_LETTERS, **SIGNS}
SPACES = {" ": 268, "\u00a0": 268, "\u2002": 500, "\u2003": 1000, "\u2009": 166, "\u202f": 166}
ALIASES = {"\u00ad": "-", "\u2010": "-", "\u2011": "-", "\u2015": "—", "\u2044": "/"}
KERN = {
    "Po": -40, "Pr": -23, "Pa": -28, "Pe": -26, "Li": 11, "La": -8, "Lu": -17,
    "To": -52, "Ta": -56, "Te": -52, "Tr": -28, "Tu": -32, "Ty": -25, "Ti": -8,
    "Av": -43, "Aw": -28, "Ay": -36, "AV": -50, "AW": -36, "AT": -43,
    "VA": -43, "Vo": -25, "Va": -37, "Wa": -24, "Wo": -24, "WA": -36,
    "Ya": -47, "Yo": -45, "Ye": -35, "Fo": -43, "Fa": -38,
    "r.": -22, "7.": -42, "Da": -14, "Sa": -22, "rt": -9, "al": -10,
    "um": 21, "an": 14, "ff": 25, "es": 12, "ry": -16, "ar": -10,
    "am": -6, "mp": -8, "pl": -9, "le": -12, "to": -6, "ro": -12, "ra": -11,
}
PACE = {"o": "PLm", "a": "Srl", "e": "mk", "r": "ABa", "i": "LT",
        "n": "oi", "l": "ap", "t": "sr", "u": "Lb"}
LOW = {"\u0326", "\u0327", "\u0328", "\u0323"}
RIGHT_CARON = "ďĽľť"
SIDE_MARK = "caron.side"
TURNED_COMMA = "comma.above"


def name(c):
    return UV2AGL.get(ord(c), f"uni{ord(c):04X}")


def accent_class(mark):
    if mark == "\u0328":
        return "ogonek"
    if mark == "\u0327":
        return "cedilla"
    return "below" if mark in LOW else "above"


def accents():
    """Include Latin-1, Latin Extended-A, Romanian and common additional accents."""
    extra = "ȘșȚțẀẁẂẃẄẅỲỳǴǵǍǎǏǐǑǒǓǔǦǧǨǩǰǸǹǼǽǾǿȦȧȨȩȮȯȲȳ"
    for char in "".join(map(chr, range(192, 384))) + extra:
        if char in LETTERS:
            continue
        base, mark = unicode.normalize("NFD", char)
        if base in "ij" and mark not in LOW:
            base = {"i": "ı", "j": "ȷ"}[base]
        assert base in LETTERS and mark in ACCENTS, char
        yield char, base, mark


def targets(char, glyph, advance):
    """One set of anchors serves the composites and combining marks."""
    width = advance - TRACKING
    x = round(width / 2)
    if char in "Ll":
        top = 134
    elif char in "rft":
        top = x + 12
    elif char in "ıȷ":
        top = x + 10
    else:
        top = x + 30
    bottom = x - 7
    origin = glyph.yMin
    return {
        "above": (top, max(491, glyph.yMax + 41)),
        "below": (bottom, min(-38, glyph.yMin - 25)),
        "cedilla": (bottom, origin + 26),
        "ogonek": (round(width * (0.76 if char in "AaUu" else 0.63)), origin + 18),
    }


def add_features(font, variants, groups, anchors):
    rules = ["languagesystem DFLT dflt;", "languagesystem latn dflt;"]
    for c, forms in groups.items():
        rules.append(f"@g_{name(c)} = [{' '.join(forms)}];")
    letters = [g for ch, forms in groups.items() if ch.isalnum() for g in forms]
    rules.extend([
        "@letters = [" + " ".join(letters) + "];",
        "@last = [" + " ".join(ENDINGS) + "];",
        "@flat = [" + " ".join(k + ".end" for k in ENDINGS) + "];",
        "feature calt {",
        "lookup pace {",
        "lookupflag IgnoreMarks;",
    ])
    for char, prior in PACE.items():
        rules.append(f"sub [{' '.join(prior)}] {char}' by {char}.alt;")
    rules.extend(["} pace;", "lookup twins {", "lookupflag IgnoreMarks;"])
    for root in variants:
        rules.append(f"sub {root} {root}' by {root}.alt;")
    rules.extend([
        "} twins;", "lookup finish {", "lookupflag IgnoreMarks;",
        "ignore sub @last' @letters;", "sub @last' by @flat;", "} finish;",
        "lookup exits {", "lookupflag IgnoreMarks;",
        "sub a' @g_n by a.near;", "sub u' @g_m by u.near;", "} exits;",
        "} calt;", "feature kern {", "lookupflag IgnoreMarks;",
    ])
    for (left, right), amount in KERN.items():
        rules.append(f"pos @g_{name(left)} @g_{name(right)} {amount};")
    rules.append("} kern;")
    for mark in ACCENTS:
        rules.append(f"markClass {name(mark)} <anchor 0 0> @m_{accent_class(mark)};")
    rules.append("feature mark {")
    for base, positions in anchors.items():
        choices = " ".join(f"<anchor {x} {y}> mark @m_{k}" for k, (x, y) in positions.items())
        rules.append(f"pos base {base} {choices};")
    rules.append("} mark;")
    addOpenTypeFeaturesFromString(font, "\n".join(rules))


def build():
    glyphs = {}
    advances, cmap, groups, anchors = {}, {}, {}, {}
    variants = []

    def add(key, glyph, width):
        assert key not in glyphs, key
        glyphs[key] = glyph
        glyph.recalcBounds(glyphs)
        advances[key] = width

    def ink(key, char, form, path, width, weight):
        add(key, draw(outline(path, char, form, weight)), width)

    # Missing glyphs should be visible during proofreading.
    ink(".notdef", "?", "box", "M6 1 L6 62 L43 62 L43 1 L6 1 M6 1 L43 62", 500, 2.8)
    for ch, width in SPACES.items():
        key = name(ch)
        cmap[ord(ch)] = key
        add(key, draw(), width)
    for mark, path in ACCENTS.items():
        cmap[ord(mark)] = name(mark)
        ink(name(mark), mark, "mark", path, 0, NIB_RADIUS * 0.88)
    ink(SIDE_MARK, "ˇ", "mark", "M2 17 Q3 8 -3 0", 0, NIB_RADIUS * 0.86)
    ink(TURNED_COMMA, "ģ", "mark", "M-2 6 Q-3 12 4 18", 0, NIB_RADIUS * 0.88)

    for char, (width, path) in LETTERS.items():
        key = name(char)
        cmap[ord(char)] = key
        forms = {"base": (width, path)}
        if char.isalnum():
            forms["alt"] = ALTERNATES.get(char, (width, path))
            variants.append(key)
        if char in ENDINGS:
            forms["end"] = ENDINGS[char]
        if char in CLOSE:
            forms["near"] = CLOSE[char]
        groups[char] = []
        for form, (w, path) in forms.items():
            g = key if form == "base" else f"{key}.{form}"
            ink(g, char, form, path, w * 10 + TRACKING, NIB_RADIUS)
            groups[char].append(g)
            if char.isalpha():
                anchors[g] = targets(char, glyphs[g], advances[g])

    for char, base, mark in accents():
        key = name(char)
        cmap[ord(char)] = key
        variants.append(key)
        for suffix in ("", ".alt"):
            ref = name(base) + suffix
            which = name(mark)
            dx, dy = anchors[ref][accent_class(mark)]
            advance = advances[ref]
            if char in RIGHT_CARON:
                which = SIDE_MARK
                dx = round(advance * 0.56) if char == "Ľ" else advance + 52
                dy = 538
                if char != "Ľ":
                    advance += 118
            elif char == "ģ":
                which = TURNED_COMMA
                dx, dy = anchors[ref]["above"]
            elif char in "ĶķĻļŅņŖŗ":
                which = name("\u0326")
                dx, dy = anchors[ref]["below"]
            pen = TTGlyphPen(glyphs)
            pen.addComponent(ref, (1, 0, 0, 1, 0, 0))
            pen.addComponent(which, (1, 0, 0, 1, dx, dy))
            g = key + suffix
            add(g, pen.glyph(), advance)
            groups[base].append(g)
            anchors[g] = targets(base, glyphs[g], advance)
    for alias, source in ALIASES.items():
        cmap[ord(alias)] = name(source)

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({k: (advances[k], g.xMin) for k, g in glyphs.items()})
    fb.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT, lineGap=0)
    fb.setupNameTable({
        "familyName": FAMILY, "styleName": "Regular", "fullName": FAMILY + " Regular",
        "uniqueFontIdentifier": "1.000;TBKI;TabikiHand-Regular", "psName": "TabikiHand-Regular",
        "version": "Version 1.000", "designer": "Tabiki", "manufacturer": "Tabiki",
        "description": "A quick felt pen for trip names and notes on a folded road map.",
        "copyright": "Copyright (c) 2026 Kiriketsuki",
        "licenseDescription": (ROOT / "LICENSE").read_text(encoding="utf8").strip(),
    })
    fb.setupOS2(
        sTypoAscender=ASCENT, sTypoDescender=DESCENT, sTypoLineGap=0,
        usWinAscent=ASCENT, usWinDescent=-DESCENT, sxHeight=475, sCapHeight=701,
        achVendID="TBKI", fsSelection=192, version=4, fsType=0,
    )
    fb.setupPost()
    font = fb.font
    font.recalcTimestamp = False
    # A fixed font epoch keeps two builds byte for byte identical.
    font["head"].created = font["head"].modified = 3839184000
    add_features(font, variants, groups, anchors)
    buf = io.BytesIO()
    font.flavor = "woff2"
    font.save(buf)
    content = buf.getvalue()
    if len(content) > 60_000:
        raise ValueError(f"Tabiki Hand exceeds 60 KB at {len(content)} bytes")
    return content


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUTPUT)
    args = parser.parse_args()
    data = build()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print(f"{args.out.name} uses {len(data)} bytes")
