"""Draw any moment of any flight, without a desktop.

This is extension/flight.js in Python. It uses the same shaders, maps and flight
paths, so its pictures match what the screensaver shows. wallpaper.py builds on it.

Needs: pip install moderngl numpy opencv-python-headless   (and EGL, e.g. Mesa)
"""
import json
import pathlib

import cv2
import moderngl
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCENES = ROOT / "extension" / "scenes"
PLACES = json.loads((SCENES / "maps" / "places.json").read_text())
FLIGHTS = json.loads((SCENES / "flights.json").read_text())
NIGHT, MOON, STARS = 8, 0.011, 0.045  # see flight.js
RAD = np.pi / 180

RENDERERS = {
    "land": (["common.glsl", "sky.glsl", "stars.glsl", "land.frag"], {
        "u_colour": ("picture", "/colour.jpg"), "u_light": ("picture", "/light.jpg"), "u_cloud": ("tile", "/clouds.jpg"),
        "u_ground": ("ground", "/ground.png"), "u_shade": ("table", "/shade.png"), "u_air": ("table", "/air.png"),
        "u_noise": ("tile", "shared/noise.jpg"), "u_stars": ("cells", "shared/stars.png")}),
    "sea": (["common.glsl", "sky.glsl", "sea.frag"], {
        "u_colour": ("picture", "/colour.jpg"), "u_puffs": ("tile", "/puffs.jpg"), "u_air": ("table", "/air.png"),
        "u_waves": ("tile", "shared/waves.jpg"), "u_noise": ("tile", "shared/noise.jpg")}),
    "space": (["common.glsl", "stars.glsl", "space.frag"], {
        "u_map": ("picture", "/map.jpg"), "u_glow": ("table", "/glow.png"), "u_stars": ("cells", "shared/stars.png")}),
}

VERTEX = ("#version 330\nin vec2 at; out vec2 uv;\n"
          "void main() { uv = vec2(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5); gl_Position = vec4(at, 0.0, 1.0); }")


def moment(flight, progress):
    """[from, to] pairs move evenly through a flight, everything else stays."""
    now = {}
    for key, value in flight.items():
        if isinstance(value, list) and len(value) == 2:
            a, b = (np.array(v, float) for v in value)
            value = a + (b - a) * progress
        now[key] = value
    return now


def direction(azimuth, height):
    a, e = azimuth * RAD, height * RAD
    return np.array([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)])


def lookup(xs, rows, x):
    return np.array([np.interp(x, xs, column) for column in np.array(rows).T])


class Place:
    """One place with its maps on the graphics card."""

    def __init__(self, name):
        self.place = PLACES[name]
        self.flights = FLIGHTS[name]["flights"]
        self.dawn = FLIGHTS[name].get("dawn")
        self.renderer = FLIGHTS[name]["renderer"]
        parts, maps = RENDERERS[self.renderer]
        body = "\n".join((SCENES / part).read_text() for part in parts)
        self.context = moderngl.create_context(standalone=True, backend="egl")
        self.program = self.context.program(VERTEX, fragment_shader=(
            f"#version 330\n#define texture2D texture\nin vec2 uv; out vec4 colour;\n{body}\n"
            "void main() { colour = picture(uv); }"))
        corners = self.context.buffer(np.array([-1, -1, 1, -1, -1, 1, 1, 1], "f4").tobytes())
        self.quad = self.context.vertex_array(self.program, [(corners, "2f", "at")])
        self.canvas = None
        self.textures = [self._load(i, uniform, kind, SCENES / "maps" / (name + file if file[0] == "/" else file))
                         for i, (uniform, (kind, file)) in enumerate(maps.items())]

    def _load(self, unit, uniform, kind, path):
        image = cv2.cvtColor(cv2.imread(str(path)), cv2.COLOR_BGR2RGB)
        if kind == "ground":  # red and green are one 16-bit number
            red, green, blue = (image[..., i].astype(np.uint16) for i in range(3))
            image = np.dstack([red << 8 | green, blue * 257])
        elif kind in ("table", "cells"):  # high bytes on the left, low bytes on the right
            high, low = np.hsplit(image.astype(np.uint16), 2)
            image = high << 8 | low
        image = np.ascontiguousarray(image)
        texture = self.context.texture(image.shape[1::-1], image.shape[2], image.tobytes(), alignment=1,
                                       dtype="f1" if image.dtype == np.uint8 else "nu2")
        texture.repeat_x = texture.repeat_y = kind == "tile"
        if kind in ("picture", "tile"):
            texture.build_mipmaps()
            texture.filter = moderngl.LINEAR_MIPMAP_LINEAR, moderngl.LINEAR
        else:
            texture.filter = (moderngl.NEAREST if kind == "cells" else moderngl.LINEAR,) * 2
        texture.use(unit)
        if uniform in self.program:
            self.program[uniform].value = unit
        return texture

    def draw(self, seconds, width, height, flight=0, dark=False, clock=None):
        """The picture as an array of blue, green and red bytes."""
        path = dict(self.flights[flight])
        dawn = self.dawn if dark and flight == 0 else None
        if dawn:
            path.update(dawn["path"])
        now = moment(path, min(1, seconds / path["time"]))
        if dawn:
            now["gain"] = np.exp(np.interp(now["sun"], dawn["sun"], np.log(dawn["gain"])))
            now["night"] = np.interp(now["sun"], dawn["sun"], dawn["night"])
        aspect = width / height
        lens = np.tan(now["fov"] * RAD / 2) * min(1, 16 / 9 / aspect)
        values = {"u_time": seconds if clock is None else clock, "u_gain": now["gain"], "u_tint": now["tint"],
                  "u_pixel": (2 * lens / height, self.place["pixels"])}
        getattr(self, "_" + self.renderer)(values, now, lens, aspect)
        with self.context:
            for name, value in values.items():
                if name in self.program:
                    value = np.atleast_1d(value).astype(float)
                    self.program[name].value = tuple(value) if len(value) > 1 else value[0]
            for unit, texture in enumerate(self.textures):
                texture.use(unit)
            canvas = self._canvas((width, height))
            canvas.use()
            self.quad.render(moderngl.TRIANGLE_STRIP)
            image = np.frombuffer(canvas.read(components=3, alignment=1), np.uint8).reshape(height, width, 3)
        return cv2.cvtColor(image[::-1], cv2.COLOR_RGB2BGR)

    def _canvas(self, size):
        """The surface to draw on, made anew only when the size changes."""
        if self.canvas and self.canvas.size != size:
            for part in (*self.canvas.color_attachments, self.canvas.depth_attachment, self.canvas):
                part.release()
            self.canvas = None
        self.canvas = self.canvas or self.context.simple_framebuffer(size, 3)
        return self.canvas

    @staticmethod
    def _aim(values, forward, right, lens, aspect):
        values.update(u_fwd=forward, u_right=right * lens * aspect, u_up=np.cross(right, forward) * lens)

    def _daylight(self, values, now, azimuth, lens, aspect):
        place, height = self.place, float(now["sun"])
        rows = place["els"]
        i = int(np.clip(np.searchsorted(rows, height) - 1, 0, len(rows) - 2))
        share = np.clip((height - rows[i]) / (rows[i + 1] - rows[i]), 0, 1)
        yaw = now["yaw"] * RAD
        self._aim(values, direction(now["yaw"], now["pitch"]), np.array([np.cos(yaw), -np.sin(yaw), 0]), lens, aspect)
        values.update(u_cam=now["cam"], u_fill=now["fill"], u_sun=direction(azimuth, height), u_dark=(0, 0, 0, 0),
                      u_sunE=lookup(rows, place["sun"], height), u_skyE=lookup(rows, place["sky"], height),
                      u_rows=(i, i + 1, share, NIGHT))

    def _land(self, values, now, lens, aspect):
        place, night = self.place, now.get("night", 0)
        self._daylight(values, now, place["sunAz"], lens, aspect)
        low, high = place["low"], place["high"]
        first, last = np.tan(np.array(place["lights"]) * RAD)
        moon = np.array([0.62, 0.82, 1.15]) * MOON * night
        a, t = now["lat"] * RAD, now["stars"] * RAD
        values["u_skyE"] = values["u_skyE"] + np.array(place["sky"][NIGHT]) * moon * [0.9, 1, 1]
        values.update(
            u_moonE=np.array([0.75, 0.85, 1]) * MOON * night, u_dark=(*moon, STARS * night), u_mist=now["mist"],
            u_land=(place["size"], high, high - low, low),
            u_haze=(now["haze"], np.clip((np.tan(now["sun"] * RAD) - first) / (last - first), 0, 1), place["albedo"], now["cirrus"]),
            u_pole=(0, np.cos(a), np.sin(a)), u_east=(-np.sin(t), -np.cos(t) * np.sin(a), np.cos(t) * np.cos(a)),
            u_north=(np.cos(t), -np.sin(t) * np.sin(a), np.sin(t) * np.cos(a)))

    def _sea(self, values, now, lens, aspect):
        self._daylight(values, now, now["az"], lens, aspect)
        values.update(u_land=(self.place["size"], 0, 0, 0), u_haze=(now["haze"], 0, self.place["albedo"], now["cirrus"]),
                      u_deep=self.place["deep"])

    def _space(self, values, now, lens, aspect):
        frame = np.array(self.place["frame"])  # from the globe to the flight path
        track = now["track"] * RAD
        up = np.array([0, np.sin(track), np.cos(track)])
        x, y, z = frame.T @ up
        lat, lon = np.arcsin(z), np.arctan2(y, x)
        north = frame @ [-np.sin(lat) * np.cos(lon), -np.sin(lat) * np.sin(lon), np.cos(lat)]
        east = frame @ [-np.sin(lon), np.cos(lon), 0]

        def toward(azimuth, height):
            e, n, u = direction(azimuth, height)
            return north * n + east * e + up * u

        self._aim(values, toward(now["yaw"], now["pitch"]), np.cross(toward(now["yaw"], 0), up), lens, aspect)
        a, b, t = -3 * RAD, 190.6 * RAD, 200 * RAD
        sun = frame @ [np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)]
        rise = np.clip((np.arcsin(sun @ up) / RAD + 20.4) / 1.3, 0, 1)
        rise = rise * rise * (3 - 2 * rise)
        values.update(
            u_cam=up * (6371 + 420), u_sun=sun, u_moon=toward(-8, 52), u_window=self.place["window"],
            u_sunT=rise * (np.array([1, 0.5, 0.2]) * (1 - rise) + np.array([1, 0.9, 0.78]) * rise),
            u_east=frame @ [np.cos(t), np.sin(t), 0], u_north=frame @ [-np.sin(t), np.cos(t), 0], u_pole=frame @ [0, 0, 1],
            u_level=(0.0013, 1, 1, self.place["km"]))
        for i, (s, c, width) in enumerate(now["storms"]):
            values[f"u_flash{i}"] = (s, c, 0.035 * flicker(values["u_time"], i), width)


def flicker(clock, which):
    """Lightning: quiet for seconds, then a few quick flashes."""
    beat = clock / 2.7 + which * 5.31
    chance = abs(np.sin(np.floor(beat) * 127.1 + which * 311.7) * 43758.5) % 1
    if chance < 0.45:
        return 0.0
    since = (beat % 1) * 2.7 - np.array([0.1, 0.23, 0.31, 0.62]) * (0.6 + chance)
    flashes = np.where(since < 0, 0, np.exp(-np.maximum(since, 0) * 16)) * [1, 0.5, 0.8, 0.35]
    return float(flashes.sum() * chance)
