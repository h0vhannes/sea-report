#!/usr/bin/env python3
"""Draw the Sea Report app icon as PNGs using only the standard library.

    python3 scripts/make_icons.py  ->  icons/icon-{180,192,512}.png

The art keeps its key shapes inside the central 80% circle, so the same
image works as a "maskable" icon on Android and as the iOS home-screen icon.
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"

SKY_TOP = (11, 29, 42)       # deep navy
SKY_BOTTOM = (16, 64, 84)    # sea-blue
SUN = (245, 184, 61)
WAVE_BACK = (31, 142, 158)
WAVE_FRONT = (60, 198, 212)
FOAM = (232, 246, 248)


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def colour_at(x, y):
    """x, y in 0..1. Returns an RGB tuple of floats."""
    c = lerp(SKY_TOP, SKY_BOTTOM, y)
    # Sun
    if (x - 0.66) ** 2 + (y - 0.36) ** 2 < 0.125 ** 2:
        c = SUN
    # Back wave
    back = 0.60 + 0.035 * math.sin(x * 2 * math.pi * 1.5 + 0.8)
    if y > back:
        c = WAVE_BACK
    # Front wave with a thin foam crest
    front = 0.69 + 0.05 * math.sin(x * 2 * math.pi * 1.2 + 2.6)
    if front < y < front + 0.022:
        c = FOAM
    elif y >= front + 0.022:
        c = lerp(WAVE_FRONT, WAVE_BACK, min(1, (y - front) / 0.35))
    return c


def render(size, ss=3):
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter type 0
        for px in range(size):
            r = g = b = 0.0
            for sy in range(ss):
                for sx in range(ss):
                    cr, cg, cb = colour_at((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size)
                    r += cr; g += cg; b += cb
            n = ss * ss
            row += bytes((round(r / n), round(g / n), round(b / n)))
        rows.append(bytes(row))
    return b"".join(rows)


def png(size, raw):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main():
    OUT.mkdir(exist_ok=True)
    for size in (512, 192, 180):
        path = OUT / f"icon-{size}.png"
        path.write_bytes(png(size, render(size)))
        print(f"Wrote {path.name}")


if __name__ == "__main__":
    main()
