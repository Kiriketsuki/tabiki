"""Turn an ordered set of pen strokes into a TrueType outline."""

import math
import random
import re
from math import cos, exp, pi, sin

import numpy as np
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely import Polygon, convex_hull, multipoints, union_all
from shapely.geometry.polygon import orient

# A round felt tip wears a little flat along one edge.
ANGLES = np.arange(24) * pi / 12
TIP = np.stack([np.cos(ANGLES), np.clip(np.sin(ANGLES), -0.78, 0.94)], axis=-1)
TIP = TIP @ np.array([[1, 0.18], [-0.16, 1]])


def samples(path):
    """Walk each stroke from contact to lift, using short chords."""
    for stroke in path.split("M")[1:]:
        terms = iter(re.findall(r"[LQC]|-?[0-9]+(?:[.][0-9]+)?", stroke))

        def point():
            return complex(float(next(terms)), float(next(terms)))

        a = point()
        trace = [a]
        for command in terms:
            b = point()
            c = point() if command != "L" else b
            z = point() if command == "C" else c
            steps = math.ceil((abs(b - a) + abs(c - b) + abs(z - c)) / 3.6)
            for j in range(1, steps + 1):
                t = j / steps
                k = 1 - t
                if command == "L":
                    xy = a * k + b * t
                elif command == "Q":
                    xy = a * k * k + 2 * k * t * b + c * t * t
                else:
                    xy = a * k**3 + 3 * b * k * k * t + 3 * c * k * t * t + z * t**3
                if abs(xy - trace[-1]) > 0.04:
                    trace.append(xy)
            a = z
        yield trace


def outline(path, char, form, radius):
    """Press at the start, move quickly on the turn and lift with a blunt end."""
    generator = random.Random(f"{char}.{form}.20")

    def noise():
        return generator.uniform(-1, 1)

    mark = form == "mark"
    lean = 0.09 + 0.044 * noise() + (0.031 if form == "end" else 0)
    baseline = 0 if mark else noise() * 1.16
    stretch = 1 + noise() * 0.021
    weight = radius * (1 + 0.021 * noise())
    polygons = []
    for trace in samples(path):
        phase = noise() * pi
        length = sum(abs(b - a) for a, b in zip(trace, trace[1:])) or 1
        points = []
        pos = 0
        for j, z in enumerate(trace):
            if j:
                pos += abs(z - trace[j - 1])
            tangent = trace[min(j + 1, len(trace) - 1)] - trace[max(j - 1, 0)]
            direction = tangent / max(0.001, abs(tangent))
            dx, dy = direction.real, direction.imag
            sway = 0.27 * (sin(pos * 0.23 + phase) + 0.42 * cos(pos * 0.34 + phase))
            x = z.real + lean * (z.imag - (0 if mark else 22)) - dy * sway
            y = z.imag * stretch + baseline + dx * sway
            press = 0.25 * exp(-pos / 7) + 0.095 * exp(-(length - pos) / 5)
            speed = 0.12 * sin(pi * pos / length) ** 2 + 0.13 * dy + 0.065 * dx
            r = weight * max(0.69, 1 + press - speed + 0.03 * cos(phase + pos * 0.12))
            if length < 4:
                r = weight * 1.14
            points.append((x, y, r))
        xy = np.array(points)
        disks = xy[:, None, :2] + TIP[None, :, :] * xy[:, None, 2:]
        hulls = np.concatenate([disks[:-1], disks[1:]], axis=1) if len(xy) > 1 else disks
        polygons.extend(convex_hull(multipoints(hulls)))
    return union_all(polygons).simplify(0.2, preserve_topology=True)


def draw(shape=None):
    """Round the pen edges with quadratic curves. Keep corners at pen reversals."""
    pen = TTGlyphPen(None)
    if shape is None:
        return pen.glyph(dropImpliedOnCurves=True)

    def point(z):
        return z.real, z.imag

    for obj in getattr(shape, "geoms", [shape]):
        if obj.area < 0.8:
            continue
        obj = orient(obj, sign=-1)
        for contour in [obj.exterior, *obj.interiors]:
            if Polygon(contour).area < 2:
                continue
            coords = [complex(x * 10, y * 10) for x, y in list(contour.coords)[:-1]]

            def half(i):
                return (coords[i - 1] + coords[i % len(coords)]) * 0.5

            pen.moveTo(point(half(0)))
            for i, vertex in enumerate(coords):
                a = vertex - coords[i - 1]
                b = coords[(i + 1) % len(coords)] - vertex
                if (a.conjugate() * b).real < 0.74 * abs(a) * abs(b):
                    pen.lineTo(point(vertex))
                    pen.lineTo(point(half(i + 1)))
                else:
                    pen.qCurveTo(point(vertex), point(half(i + 1)))
            pen.closePath()
    return pen.glyph(dropImpliedOnCurves=True)
