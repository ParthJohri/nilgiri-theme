#!/usr/bin/env python3
"""Draw the two wallpapers and the small pictures in the settings window.

The wallpapers are the first moment of the "Nilgiri Hills" flight, by day and by
moonlight. That is why the desktop picture itself seems to take off when the
screensaver starts. If you change the scenes, run this too.

  python3 src/wallpaper.py [width height]
"""
import sys

import cv2
import numpy as np

from flight import ROOT, Place

W, H = (int(v) for v in sys.argv[1:3]) if len(sys.argv) > 2 else (3840, 2160)
SMOOTH = 2  # drawn larger, then reduced, for clean edges
THUMB = (640, 360)
# Seconds into the first flight, and what to look at, from left (0) to right (1).
MOMENTS = {"hills": (60, 0.45), "peaks": (66, 0.5), "atolls": (20, 0.45), "orbit": (158, 0.86)}


def save(path, image, quality):
    path.parent.mkdir(exist_ok=True)
    cv2.imwrite(str(path), image, [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
    print("wrote", path.relative_to(ROOT), path.stat().st_size // 1024, "KB")


def smooth(place, seconds, width, height, **how):
    large = place.draw(seconds, width * SMOOTH, height * SMOOTH, **how)
    return cv2.resize(large, (width, height), interpolation=cv2.INTER_AREA)


def main():
    places = {name: Place(name) for name in MOMENTS}
    for name, dark in (("day", False), ("night", True)):
        save(ROOT / "wallpapers" / f"nilgiri-{name}.jpg", smooth(places["hills"], 0, W, H, dark=dark), 90)
    thumbs = {name: smooth(places[name], seconds, *THUMB) for name, (seconds, _) in MOMENTS.items()}
    # The mixed show is a fan of all four.
    w, h = THUMB
    mixed = np.zeros((h, w, 3), np.uint8)
    for i, (name, image) in enumerate(thumbs.items()):
        mask = np.zeros((h, w), np.uint8)
        x = [w * i // 4 + (40 if i else 0), w * (i + 1) // 4 + (40 if i < 3 else 0)]
        cv2.fillPoly(mask, [np.array([[x[0], 0], [x[1], 0], [x[1] - (80 if i < 3 else 0), h], [x[0] - (80 if i else 0), h]])], 255)
        shift = np.float32([[1, 0, w * ((i + 0.5) / 4 - MOMENTS[name][1])], [0, 1, 0]])
        cv2.copyTo(cv2.warpAffine(image, shift, (w, h), borderMode=cv2.BORDER_REFLECT), mask, mixed)
    for name, image in {**thumbs, "shuffle": mixed}.items():
        save(ROOT / "extension" / "thumbs" / f"{name}.jpg", image, 88)


if __name__ == "__main__":
    main()
