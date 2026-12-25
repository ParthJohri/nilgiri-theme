#!/usr/bin/env python3
"""Draw the two Nilgiri wallpapers (day and night) from scratch.

Only needed if you want to change them: pip install numpy opencv-python-headless cairocffi
  python3 src/wallpaper.py [width height]
"""
import pathlib
import sys

import cairocffi as cairo
import cv2
import numpy as np

W, H = (int(v) for v in sys.argv[1:3]) if len(sys.argv) > 2 else (3840, 2160)
OUT = pathlib.Path(__file__).resolve().parent.parent / "wallpapers"

DAY = dict(
    sky=["#9DBBDD", "#C6D8EC", "#EAEDEF", "#F8EADB"], sun=("#FFF6E6", 0.68, 0.455, 0.055, 0.95),
    ridges=["#BFD0E6", "#A2BBDA", "#7F9FCA", "#5B84B8", "#3C689F", "#284F82"],
    mist="#EEF2F6", mist_strength=0.80, tea=("#1D4A55", "#12333F"), rows=("#3E7F78", "#235A5E"), stars=0)
NIGHT = dict(
    sky=["#080C17", "#0F1830", "#1B2A4C", "#2D4170"], sun=("#E9F0FC", 0.68, 0.30, 0.021, 0.42),
    ridges=["#2B3E68", "#243558", "#1D2C4A", "#17243D", "#121C31", "#0D1626"],
    mist="#3B5079", mist_strength=0.42, tea=("#0C1A24", "#070F17"), rows=("#173440", "#0F232E"), stars=420)


def rgb(hex_colour):
    return tuple(int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))


def noise(rng, points):
    """Smooth 1-D noise across the full width, roughly in -1..1."""
    xs = np.linspace(0, W, points)
    ys = rng.uniform(-1, 1, points)
    t = np.linspace(0, W, W // 4)
    i = np.clip(np.searchsorted(xs, t, side="right") - 1, 0, points - 2)
    f = (t - xs[i]) / (xs[1] - xs[0])
    f = f * f * (3 - 2 * f)
    return ys[i] * (1 - f) + ys[i + 1] * f


def ridge_line(rng, base, height, rough):
    line = noise(rng, 5) * 0.62 + noise(rng, 9) * 0.40
    for octave, points in enumerate((19, 41, 87, 180)):
        line = line + noise(rng, points) * rough * 0.5 ** (octave + 1)
    return H * (base - height * line)


def draw(palette, path, seed=12):
    rng = np.random.default_rng(seed)  # same hills by day and by night
    star_rng = np.random.default_rng(seed + 1)
    surface = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surface)
    x = np.linspace(0, W, W // 4)

    sky = cairo.LinearGradient(0, 0, 0, H * 0.62)
    for k, colour in enumerate(palette["sky"]):
        sky.add_color_stop_rgb(k / (len(palette["sky"]) - 1), *rgb(colour))
    ctx.set_source(sky)
    ctx.paint()

    for _ in range(palette["stars"]):
        sx, sy = star_rng.uniform(0, W), H * 0.5 * star_rng.beta(1.0, 1.7)
        ctx.set_source_rgba(0.88, 0.93, 1, star_rng.uniform(0.12, 0.75))
        ctx.arc(sx, sy, H * star_rng.uniform(0.0004, 0.0011), 0, 7)
        ctx.fill()

    colour, sx, sy, radius, glow = palette["sun"]
    cx, cy = W * sx, H * sy
    halo = cairo.RadialGradient(cx, cy, 0, cx, cy, H * 0.75)
    for stop in np.linspace(0, 1, 24):
        halo.add_color_stop_rgba(stop, *rgb(colour), glow * (1 - stop) ** 2 * np.exp(-5.5 * stop))
    ctx.set_source(halo)
    ctx.paint()
    ctx.set_source_rgb(*rgb(colour))
    ctx.arc(cx, cy, H * radius, 0, 7)
    ctx.fill()

    def hill(line, top, bottom, depth):
        ctx.move_to(0, H)
        for px, py in zip(x, line):
            ctx.line_to(px, py)
        ctx.line_to(W, H)
        ctx.close_path()
        fill = cairo.LinearGradient(0, float(line.min()), 0, float(line.min()) + H * depth)
        fill.add_color_stop_rgb(0, *top)
        fill.add_color_stop_rgb(1, *bottom)
        ctx.set_source(fill)

    mist = np.array(rgb(palette["mist"]))
    count = len(palette["ridges"])
    for k, name in enumerate(palette["ridges"]):
        near = k / (count - 1)
        top = np.array(rgb(name))
        amount = palette["mist_strength"] * (1 - 0.55 * near)
        line = ridge_line(rng, 0.50 + 0.36 * near ** 1.12, 0.088 - 0.022 * near, 0.42 - 0.30 * near)
        hill(line, tuple(top), tuple(top * (1 - amount) + mist * amount), 0.20 + 0.05 * near)
        ctx.fill()

    # Nearest slope: tea rows that follow the curve of the hill.
    line = H * (0.905 - 0.060 * np.sin(x / W * 3.6 + 0.35) - 0.020 * noise(rng, 6))
    hill(line, rgb(palette["tea"][0]), rgb(palette["tea"][1]), 0.17)
    ctx.fill_preserve()
    ctx.save()
    ctx.clip()
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    light, dark = (np.array(rgb(c)) for c in palette["rows"])
    wobble = noise(rng, 14)
    for row in range(1, 15):
        t = row / 14
        drop = H * 0.0125 * row ** 1.30
        ys = line + drop + wobble * H * 0.005 * row ** 0.7
        width = H * (0.0062 + 0.0150 * t)
        # shadow, bush, sunlit top; overlapping round caps make a clipped hedge
        for shift, tone, alpha, size in ((width * 0.34, dark * 0.42, 0.75, 1.0), (0, dark, 1.0, 1.0), (-width * 0.20, light, 0.62, 0.52)):
            ctx.set_source_rgba(*tone, alpha * (1 - 0.35 * t))
            ctx.set_line_width(width * size)
            ctx.set_dash([width * 0.42, width * 0.80], row * width * 0.7)
            ctx.move_to(0, float(ys[0]) + shift)
            for px, py in zip(x[1:], ys[1:]):
                ctx.line_to(px, py + shift)
            ctx.stroke()
    ctx.restore()

    image = np.frombuffer(surface.get_data(), np.uint8).reshape(H, surface.get_stride() // 4, 4)[:, :W, :3].copy()

    # Drifting mist: soft bands, blurred small and scaled up.
    small = np.zeros((H // 8, W // 8), np.uint8)
    for _ in range(26):
        bx, by = rng.uniform(-0.1, 1.1) * W / 8, rng.uniform(0.56, 0.83) * H / 8
        cv2.ellipse(small, (int(bx), int(by)), (int(rng.uniform(0.07, 0.20) * W / 8), int(rng.uniform(0.004, 0.012) * H / 8)),
                    0, 0, 360, int(rng.uniform(50, 125)), -1, cv2.LINE_AA)
    small = cv2.GaussianBlur(small, (0, 0), sigmaX=W / 8 * 0.020, sigmaY=H / 8 * 0.0085)
    alpha = cv2.cvtColor(cv2.resize(small, (W, H), interpolation=cv2.INTER_CUBIC), cv2.COLOR_GRAY2BGR)
    alpha = cv2.convertScaleAbs(alpha, alpha=palette["mist_strength"])
    veil = np.full_like(image, tuple(int(c * 255) for c in reversed(rgb(palette["mist"]))))
    image = cv2.add(cv2.multiply(veil, alpha, scale=1 / 255), cv2.multiply(image, cv2.bitwise_not(alpha), scale=1 / 255))

    # One level of grain hides banding in the smooth sky.
    grain = rng.integers(0, 4, (H, W, 1), dtype=np.uint8)
    image = cv2.subtract(cv2.add(image, np.repeat(grain, 3, axis=2)), np.full_like(image, 1))
    OUT.mkdir(exist_ok=True)
    cv2.imwrite(str(path), image, [cv2.IMWRITE_JPEG_QUALITY, 92, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
    print("wrote", path.relative_to(OUT.parent), path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    draw(DAY, OUT / "nilgiri-day.jpg")
    draw(NIGHT, OUT / "nilgiri-night.jpg")
