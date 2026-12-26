// Flights over real places. Loads the maps of a place and works out, for any
// moment of a flight, where the camera is and how the light falls.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {createShader, readText} from './shader.js';

const {LINEAR, NEAREST, LINEAR_MIPMAP_LINEAR: DETAILED} = Cogl.PipelineFilter;
const {CLAMP_TO_EDGE: EDGE, REPEAT} = Cogl.PipelineWrapMode;

// Which pictures a renderer needs. "/" stands for the folder of the place.
const RENDERERS = {
    land: {
        parts: ['common.glsl', 'sky.glsl', 'stars.glsl', 'land.frag'],
        maps: {
            u_colour: ['picture', '/colour.jpg'], u_light: ['picture', '/light.jpg'], u_cloud: ['tile', '/clouds.jpg'],
            u_ground: ['ground', '/ground.png'], u_shade: ['table', '/shade.png'], u_air: ['table', '/air.png'],
            u_noise: ['tile', 'shared/noise.jpg'], u_stars: ['cells', 'shared/stars.png'],
        },
    },
    sea: {
        parts: ['common.glsl', 'sky.glsl', 'sea.frag'],
        maps: {
            u_colour: ['picture', '/colour.jpg'], u_puffs: ['tile', '/puffs.jpg'], u_air: ['table', '/air.png'],
            u_waves: ['tile', 'shared/waves.jpg'], u_noise: ['tile', 'shared/noise.jpg'],
        },
    },
    space: {
        parts: ['common.glsl', 'stars.glsl', 'space.frag'],
        maps: {u_map: ['picture', '/map.jpg'], u_glow: ['table', '/glow.png'], u_stars: ['cells', 'shared/stars.png']},
    },
};

const SLICE = 2.4e6; // bytes of a picture handed over at a time
const RAD = Math.PI / 180;
const NIGHT = 8; // the block of the sky table that also serves as moonlight
const MOON = 0.011; // moonlight compared with sunlight, much brighter than in reality
const STARS = 0.045; // how bright the stars are in dark mode

const mix = (a, b, x) => a + (b - a) * x;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a, k) => a.map(x => x * k);
const add = (...v) => v[0].map((_, i) => v.reduce((sum, a) => sum + a[i], 0));

// Where x lies between the rising numbers of a list: [index, share].
function between(list, x) {
    let i = 0;
    while (i < list.length - 2 && list[i + 1] < x)
        i++;
    return [i, clamp((x - list[i]) / (list[i + 1] - list[i]), 0, 1)];
}

function lookup(list, rows, x) {
    const [i, share] = between(list, x);
    return rows[i].map((v, k) => mix(v, rows[i + 1][k], share));
}

// [from, to] pairs move evenly through a flight, everything else stays.
function moment(flight, progress) {
    const now = {};
    for (const [key, value] of Object.entries(flight)) {
        if (Array.isArray(value) && value.length === 2) {
            const [a, b] = value;
            now[key] = Array.isArray(a) ? a.map((v, i) => mix(v, b[i], progress)) : mix(a, b, progress);
        } else {
            now[key] = value;
        }
    }
    return now;
}

function promised(object, start, finish, ...args) {
    return new Promise((resolve, reject) => {
        object[start](...args, (source, result) => {
            try {
                resolve((finish.constructor === Function ? finish : r => source[finish](r))(result));
            } catch (e) {
                reject(e);
            }
        });
    });
}

// The picture is decoded in another thread, so the desktop keeps running.
async function decode(path, cancellable) {
    const stream = await promised(Gio.File.new_for_path(path), 'read_async', 'read_finish',
        GLib.PRIORITY_DEFAULT_IDLE, cancellable);
    try {
        return await promised(GdkPixbuf.Pixbuf, 'new_from_stream_async',
            result => GdkPixbuf.Pixbuf.new_from_stream_finish(result), stream, cancellable);
    } finally {
        stream.close_async(GLib.PRIORITY_LOW, null, null);
    }
}

function context() {
    return global.stage.get_context?.().get_backend().get_cogl_context() ??
        Clutter.get_default_backend().get_cogl_context();
}

// How pixels become numbers of a texture format: the size of the texture, the
// 16-bit numbers per pixel, and a function that works them out row by row.
const asItIs = {size: (w, h) => [w, h], format: alpha => alpha ? 'RGBA_8888' : 'RGB_888'};

// Heights need more than 256 steps: red and green are one 16-bit number.
const heights = {
    size: (w, h) => [w, h],
    format: () => 'RG_1616',
    numbers: 2,
    convert(pixels, out, w, h, stride, step) {
        for (let y = 0, o = 0; y < h; y++) {
            for (let x = 0, i = y * stride; x < w; x++, i += step) {
                out[o++] = pixels[i] << 8 | pixels[i + 1];
                out[o++] = pixels[i + 2] * 257;
            }
        }
    },
};

// The left half holds the high bytes, the right half the low bytes.
const halves = {
    size: (w, h) => [w / 2, h],
    format: () => 'RGBA_16161616',
    numbers: 4,
    convert(pixels, out, w, h, stride, step) {
        for (let y = 0, o = 0; y < h; y++) {
            for (let x = 0, i = y * stride, j = i + w * step; x < w; x++, i += step, j += step) {
                out[o++] = pixels[i] << 8 | pixels[j];
                out[o++] = pixels[i + 1] << 8 | pixels[j + 1];
                out[o++] = pixels[i + 2] << 8 | pixels[j + 2];
                out[o++] = 65535;
            }
        }
    },
};

// What each kind of map holds, and how the shader reads between its pixels.
const KINDS = {
    picture: [asItIs, [DETAILED, LINEAR, EDGE]],
    tile: [asItIs, [DETAILED, LINEAR, REPEAT]],
    ground: [heights, [LINEAR, LINEAR, EDGE]],
    table: [halves, [LINEAR, LINEAR, EDGE]],
    cells: [halves, [NEAREST, NEAREST, EDGE]],
};

// Hands a picture to the graphics card in slices of a few milliseconds. The
// pixels stay out of JavaScript's own memory as far as possible: on GNOME 46,
// filling that quickly can stop the desktop for many seconds (a bug in GJS 1.80).
async function upload(pixbuf, kind, pause) {
    const [{size, format, numbers, convert}] = KINDS[kind];
    const {width, height, rowstride, has_alpha: alpha} = pixbuf;
    const [w, h] = size(width, height);
    const pixels = Cogl.PixelFormat[format(alpha)];
    const map = Cogl.Texture2D.new_with_format(context(), w, h, pixels);
    map.allocate();
    const slice = Math.min(h, Math.ceil(SLICE / rowstride));
    const buffer = convert ? new Uint16Array(w * slice * numbers) : null;
    for (let y = 0; y < h; y += slice) {
        await pause();
        const rows = Math.min(slice, h - y);
        let data = pixbuf.new_subpixbuf(0, y, width, rows).read_pixel_bytes().toArray();
        if (convert) {
            convert(data, buffer, w, rows, rowstride, alpha ? 4 : 3);
            data = new Uint8Array(buffer.buffer, 0, w * rows * numbers * 2);
        }
        map.set_region(0, 0, 0, y, w, rows, w, rows, pixels, convert ? w * numbers * 2 : rowstride, data);
    }
    return map;
}

export class Atlas {
    constructor(extension) {
        this._folder = `${extension.path}/scenes`;
        this._places = JSON.parse(readText(`${this._folder}/maps/places.json`));
        this._flights = JSON.parse(readText(`${this._folder}/flights.json`));
        this._cancellable = new Gio.Cancellable();
        this._loading = new Map();
    }

    static get names() {
        return ['hills', 'peaks', 'atolls', 'orbit'];
    }

    // Loads everything a place needs. Asking twice costs nothing. `pause`
    // returns a promise and decides when the next slice of work may be done.
    load(name, pause) {
        if (!this._loading.has(name))
            this._loading.set(name, this._load(name, pause));
        return this._loading.get(name);
    }

    async _load(name, pause) {
        const flight = this._flights[name];
        const maps = Object.entries(RENDERERS[flight.renderer].maps);
        const pictures = await Promise.all(maps.map(([, [, file]]) =>
            decode(`${this._folder}/maps/${file.startsWith('/') ? name + file : file}`, this._cancellable)));
        const textures = [];
        for (const [i, [uniform, [kind]]] of maps.entries())
            textures.push([uniform, await upload(pictures[i], kind, pause), KINDS[kind][1]]);
        return {name, textures, place: this._places[name], ...flight};
    }

    // Lets go of the other places.
    keepOnly(name) {
        for (const other of this._loading.keys()) {
            if (other !== name)
                this._loading.delete(other);
        }
        this.tidy();
    }

    // The garbage collector sees a tiny object, not the megabytes of graphics
    // memory behind it, so it has to be told. Never dispose of a texture by
    // hand: GNOME would do it a second time and crash.
    tidy() {
        System.gc();
    }

    shader(renderer, textures) {
        const {parts} = RENDERERS[renderer];
        return createShader(`Flight_${renderer}`, parts.map(p => readText(`${this._folder}/${p}`)).join('\n'), textures);
    }

    // The other shaders with blank maps. Drawing them once, hidden, makes the
    // graphics driver translate them now and not in the middle of the show.
    rehearsal(renderer) {
        const blank = Cogl.Texture2D.new_from_data(context(), 1, 1, Cogl.PixelFormat.RGBA_8888, 4, new Uint8Array(4));
        return Object.keys(RENDERERS).filter(other => other !== renderer).map(other =>
            this.shader(other, Object.entries(RENDERERS[other].maps).map(([uniform, [kind]]) => [uniform, blank, KINDS[kind][1]])));
    }

    destroy() {
        this._cancellable.cancel();
        this.keepOnly(null);
    }
}

// One camera run. All numbers the shader wants for a given second.
export class Flight {
    constructor(loaded, index, dark) {
        this._loaded = loaded;
        // In dark mode the first flight begins by moonlight, like the wallpaper.
        this._dawn = dark && index % loaded.flights.length === 0 ? loaded.dawn : null;
        this._path = {...loaded.flights[index % loaded.flights.length], ...this._dawn?.path};
    }

    get duration() {
        return this._path.time;
    }

    // seconds: since take-off. clock: runs on, for clouds and waves.
    uniforms(seconds, clock, width, height) {
        const now = moment(this._path, Math.min(1, seconds / this._path.time));
        if (this._dawn) {
            const [i, share] = between(this._dawn.sun, now.sun);
            now.gain = Math.exp(mix(Math.log(this._dawn.gain[i]), Math.log(this._dawn.gain[i + 1]), share));
            now.night = mix(this._dawn.night[i], this._dawn.night[i + 1], share);
        }
        // The wallpaper is 16:9 and fills the screen, so the lens does the same.
        const lens = Math.tan(now.fov * RAD / 2) * Math.min(1, 16 / 9 * height / width);
        const all = {
            u_time: [clock], u_gain: [now.gain], u_tint: now.tint,
            u_pixel: [2 * lens / height, this._loaded.place.pixels],
        };
        return this[`_${this._loaded.renderer}`](all, now, lens, width / height, clock);
    }

    _aim(all, forward, right, lens, aspect) {
        all.u_fwd = forward;
        all.u_right = scale(right, lens * aspect);
        all.u_up = scale(cross(right, forward), lens);
    }

    _look(all, {yaw, pitch}, lens, aspect) {
        const [a, b] = [yaw * RAD, pitch * RAD];
        this._aim(all, [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)],
            [Math.cos(a), -Math.sin(a), 0], lens, aspect);
    }

    _daylight(all, height, azimuth) {
        const {els, sun, sky} = this._loaded.place;
        const [a, e] = [azimuth * RAD, height * RAD];
        const [i, share] = between(els, height);
        all.u_sun = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
        all.u_sunE = lookup(els, sun, height);
        all.u_skyE = lookup(els, sky, height);
        all.u_rows = [i, i + 1, share, NIGHT];
        all.u_dark = [0, 0, 0, 0];
    }

    _land(all, now, lens, aspect) {
        const {size, low, high, albedo, sunAz, lights, sky} = this._loaded.place;
        const night = now.night ?? 0;
        this._look(all, now, lens, aspect);
        this._daylight(all, now.sun, sunAz);
        const [t0, t1] = lights.map(x => Math.tan(x * RAD));
        const moon = [0.62, 0.82, 1.15].map(c => c * MOON * night);
        all.u_skyE = add(all.u_skyE, sky[NIGHT].map((v, i) => v * moon[i] * [0.9, 1, 1][i]));
        all.u_moonE = [0.75, 0.85, 1].map(c => c * MOON * night);
        all.u_dark = [...moon, STARS * night];
        all.u_cam = now.cam;
        all.u_land = [size, high, high - low, low];
        all.u_mist = now.mist;
        all.u_haze = [now.haze, clamp((Math.tan(now.sun * RAD) - t0) / (t1 - t0), 0, 1), albedo, now.cirrus];
        all.u_fill = now.fill;
        // How the starry sky stands above this place.
        const [a, l] = [now.lat * RAD, now.stars * RAD];
        all.u_pole = [0, Math.cos(a), Math.sin(a)];
        all.u_east = [-Math.sin(l), -Math.cos(l) * Math.sin(a), Math.cos(l) * Math.cos(a)];
        all.u_north = [Math.cos(l), -Math.sin(l) * Math.sin(a), Math.sin(l) * Math.cos(a)];
        return all;
    }

    _sea(all, now, lens, aspect) {
        const {size, albedo, deep} = this._loaded.place;
        this._look(all, now, lens, aspect);
        this._daylight(all, now.sun, now.az);
        all.u_cam = now.cam;
        all.u_land = [size, 0, 0, 0];
        all.u_haze = [now.haze, 0, albedo, now.cirrus];
        all.u_deep = deep;
        all.u_fill = now.fill;
        return all;
    }

    _space(all, now, lens, aspect, clock) {
        const {frame, window, km} = this._loaded.place;
        const turn = v => frame.map(row => dot(row, v)); // from the globe to the flight path
        const globe = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
        const track = now.track * RAD;
        const up = [0, Math.sin(track), Math.cos(track)];
        const place = frame[0].map((_, i) => frame.reduce((sum, row, k) => sum + row[i] * up[k], 0));
        const [lat, lon] = [Math.asin(place[2]), Math.atan2(place[1], place[0])];
        const north = turn([-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)]);
        const east = turn([-Math.sin(lon), Math.cos(lon), 0]);
        const toward = (azimuth, height) => add(scale(north, Math.cos(azimuth * RAD) * Math.cos(height * RAD)),
            scale(east, Math.sin(azimuth * RAD) * Math.cos(height * RAD)), scale(up, Math.sin(height * RAD)));

        this._aim(all, toward(now.yaw, now.pitch), cross(toward(now.yaw, 0), up), lens, aspect);
        all.u_cam = scale(up, 6371 + 420);
        all.u_sun = turn(globe(-3 * RAD, 190.6 * RAD));
        const height = Math.asin(dot(all.u_sun, up)) / RAD;
        let rise = clamp((height + 20.4) / 1.3, 0, 1);
        rise = rise * rise * (3 - 2 * rise);
        all.u_sunT = [1, 0.5, 0.2].map((c, i) => rise * mix(c, [1, 0.9, 0.78][i], rise));
        all.u_moon = toward(-8, 52);
        const x = 200 * RAD;
        all.u_east = turn([Math.cos(x), Math.sin(x), 0]);
        all.u_north = turn([-Math.sin(x), Math.cos(x), 0]);
        all.u_pole = turn([0, 0, 1]);
        all.u_window = window;
        all.u_level = [0.0013, 1, 1, km];
        now.storms.forEach((storm, i) => (all[`u_flash${i}`] = [storm[0], storm[1], 0.035 * flicker(clock, i), storm[2]]));
        return all;
    }
}

// Lightning: quiet for seconds, then a few quick flashes.
function flicker(clock, which) {
    const beat = clock / 2.7 + which * 5.31;
    const chance = Math.abs(Math.sin(Math.floor(beat) * 127.1 + which * 311.7) * 43758.5) % 1;
    if (chance < 0.45)
        return 0;
    const t = (beat % 1) * 2.7;
    return [0.1, 0.23, 0.31, 0.62].reduce((sum, start, i) => {
        const since = t - start * (0.6 + chance);
        return since < 0 ? sum : sum + Math.exp(-since * 16) * [1, 0.5, 0.8, 0.35][i];
    }, 0) * chance;
}
