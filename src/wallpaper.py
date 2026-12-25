#!/usr/bin/env python3
"""Draw the two Nilgiri wallpapers (day and night).

They are the first frame of the "Ridge Flight" screensaver, drawn from the same
file, extension/scenes/flight.frag. That is why the desktop picture itself seems
to take off when the screensaver starts. If you change the scene, run this too.

Needs: pip install moderngl numpy opencv-python-headless   (and EGL, e.g. Mesa)
  python3 src/wallpaper.py [width height]
"""
import pathlib
import sys

import cv2
import moderngl
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = (int(v) for v in sys.argv[1:3]) if len(sys.argv) > 2 else (3840, 2160)
SMOOTH = 2  # drawn larger, then reduced, for clean edges

VERTEX = "#version 330\nin vec2 at; out vec2 uv;\nvoid main() { uv = at * 0.5 + 0.5; gl_Position = vec4(at, 0.0, 1.0); }"


def load(name):
    """The scene as a complete fragment shader."""
    scenes = ROOT / "extension" / "scenes"
    text = (scenes / "common.glsl").read_text() + (scenes / f"{name}.frag").read_text()
    return f"#version 330\nin vec2 uv; out vec4 colour;\n{text}\nvoid main() {{ colour = vec4(scene(uv), 1.0); }}"


def main():
    context = moderngl.create_context(standalone=True, backend="egl")
    program = context.program(vertex_shader=VERTEX, fragment_shader=load("flight"))
    corners = context.buffer(np.array([-1, -1, 1, -1, -1, 1, 1, 1], "f4").tobytes())
    quad = context.vertex_array(program, [(corners, "2f", "at")])
    size = (W * SMOOTH, H * SMOOTH)
    target = context.simple_framebuffer(size, 3)
    target.use()
    program["u_res"].value = size
    program["u_time"].value = 0.0

    grain = np.random.default_rng(12).integers(0, 3, (H, W, 1), dtype=np.uint8)
    for name, night in (("day", 0.0), ("night", 1.0)):
        program["u_night"].value = night
        quad.render(moderngl.TRIANGLE_STRIP)
        image = np.frombuffer(target.read(components=3), np.uint8).reshape(size[1], size[0], 3)
        image = cv2.cvtColor(cv2.resize(image, (W, H), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR)
        image = cv2.subtract(cv2.add(image, np.repeat(grain, 3, axis=2)), np.full_like(image, 1))
        path = ROOT / "wallpapers" / f"nilgiri-{name}.jpg"
        path.parent.mkdir(exist_ok=True)
        cv2.imwrite(str(path), image, [cv2.IMWRITE_JPEG_QUALITY, 92, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
        print("wrote", path.relative_to(ROOT), path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
