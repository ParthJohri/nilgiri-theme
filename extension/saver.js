// The screensaver: waits until the computer is idle, shows a scene on every
// monitor, and hands over to GNOME's own blanking and locking.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Atlas, Flight} from './flight.js';
import {createShader} from './shader.js';

const GRACE = 10; // seconds, the same as GNOME's own fade before it locks
const FADE_IN = 2200, FADE_OUT = 420, CROSS_FADE = 4000, GO_DARK = 3000; // milliseconds
const TAKE_OFF = 2.6, LANDING = 0.22; // seconds the camera needs to speed up and to stop
const LOAD_AHEAD = 14; // seconds before a flight ends, the next place is loaded
const REHEARSAL = 4; // pictures drawn before the show becomes visible
const BEHIND_THE_CURTAIN = 1; // of 255: invisible, but GNOME still draws it
const NUDGE = 12; // pixels the pointer may drift without waking the screen
const INHIBIT_IDLE = 8; // GSM_INHIBITOR_FLAG_IDLE

// How much work one second of film may be, from best to lightest: draw every
// or every other frame, and how large the picture is before it is enlarged.
// A steady 30 frames of a sharp picture look better than 60 of a blurred one.
const STEPS = [
    [1, 1], [1, 0.86], [1, 0.74], [2, 0.94], [2, 0.82], [2, 0.71],
    [2, 0.6], [2, 0.5], [2, 0.42], [2, 0.34], [2, 0.27],
];
const cost = ([every, size]) => size * size / every;
const START_PIXELS = 1920 * 1200; // larger screens start further down the list
const CALM = 4; // seconds without trouble before a better step is tried
const SETTLE = 1.6; // seconds of fading in, when changes are not visible yet
const learned = new Map(); // what worked last time, for each kind of scene

// Enlarges a picture smoothly. GNOME would use the nearest pixel instead.
const ENLARGE = `
uniform vec2 u_size;
vec4 picture(vec2 uv) {
  vec2 p = uv * u_size - 0.5, i = floor(p), f = p - i;
  vec4 a = texture2D(cogl_sampler0, clamp((i + vec2(0.5, 0.5)) / u_size, 0.0, 1.0));
  vec4 b = texture2D(cogl_sampler0, clamp((i + vec2(1.5, 0.5)) / u_size, 0.0, 1.0));
  vec4 c = texture2D(cogl_sampler0, clamp((i + vec2(0.5, 1.5)) / u_size, 0.0, 1.0));
  vec4 d = texture2D(cogl_sampler0, clamp((i + vec2(1.5, 1.5)) / u_size, 0.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;

const now = () => GLib.get_monotonic_time() / 1e6;

function call(bus, name, path, iface, method, params = null) {
    return new Promise((resolve, reject) => {
        bus.call(name, path, iface, method, params, null, Gio.DBusCallFlags.NO_AUTO_START, 2000, null,
            (connection, result) => {
                try {
                    resolve(connection.call_finish(result).recursiveUnpack());
                } catch (e) {
                    reject(e);
                }
            });
    });
}

// Ask a system service for one property, or get null if it is not there.
async function property(name, path, iface, key) {
    try {
        const [value] = await call(Gio.DBus.system, name, path, 'org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)', [iface, key]));
        return value;
    } catch {
        return null;
    }
}

// On a real screen the graphics driver sets the pace. Without a graphics card
// or without a screen nothing does, and unfinished pictures would pile up
// until the desktop stops responding. This invisible actor is painted last
// and waits until the picture is really done.
const Pace = GObject.registerClass({
    GTypeName: 'Nilgiri_Pace',
}, class Pace extends Clutter.Actor {
    vfunc_paint(context) {
        context.get_framebuffer().finish();
    }
});

// One flight on one monitor.
class Scene {
    constructor(atlas, loaded, index, dark, weather, frame, monitor) {
        this.flight = new Flight(loaded, index, dark);
        this._weather = weather;
        this.kind = loaded.renderer;
        this._monitor = monitor;
        this._shader = atlas.shader(loaded.renderer, loaded.textures);
        this._enlarge = createShader('Enlarge', ENLARGE);

        this.actor = new Clutter.Actor();
        this._picture = new St.Widget({style: 'background-color: #000000;'});
        this._picture.add_effect(this._shader);
        this.actor.add_child(this._picture);
        this.actor.add_effect(this._enlarge);
        frame.add_child(this.actor);
    }

    setSize(quality) {
        const {width, height} = this._monitor;
        const real = Math.max(this.actor.get_resource_scale(), 1);
        const buffer = Math.ceil(real);
        const w = Math.max(16, Math.round(width * real * quality / buffer));
        const h = Math.max(16, Math.round(height * real * quality / buffer));
        this._picture.set_size(w, h);
        this.actor.set_size(w, h);
        this.actor.set_scale(width / w, height / h);
        this._enlarge.enabled = w !== width;
        this._enlarge.uniform('u_size', w * buffer, h * buffer);
        this._size = [w * buffer, h * buffer];
    }

    // seconds: how long this flight has been in the air.
    draw(seconds) {
        for (const [key, values] of Object.entries(this.flight.uniforms(seconds, this._weather + seconds, ...this._size)))
            this._shader.uniform(key, ...values);
        this._shader.queue_repaint();
    }
}

// Covers all monitors and swallows input until the user is back.
class Show {
    constructor(extension, {scene, clock, onInput}) {
        this._atlas = new Atlas(extension);
        // A mixed show begins where the wallpaper is, then goes anywhere.
        this._mixed = scene === 'shuffle';
        this._place = this._mixed ? 'hills' : scene;
        this._visits = {};
        this._clockWanted = clock;
        this._onInput = onInput;
        this._dark = St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;
        this._begun = now();
    }

    // Loads the first place. Nothing is visible yet, and the desktop keeps
    // running between the slices of work.
    async prepare() {
        this._first = await this._atlas.load(this._place, () => new Promise(resolve => {
            this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1, () => {
                this._timer = 0;
                resolve();
                return GLib.SOURCE_REMOVE;
            });
        }));
        this._atlas.tidy();
    }

    // Anything in here may throw. The caller then has to call destroy(),
    // which removes the cover and gives the input back in every case.
    start() {
        this._begun = now();
        this._cover = new St.Widget({
            name: 'nilgiriSaver', style_class: 'nilgiri-saver', reactive: true, opacity: BEHIND_THE_CURTAIN,
            width: global.stage.width, height: global.stage.height,
        });
        this._cover.connect('captured-event', (_actor, event) => this._onEvent(event));
        Main.layoutManager.uiGroup.add_child(this._cover);
        Main.layoutManager.uiGroup.set_child_above_sibling(this._cover, null);

        this._pixels = Math.max(...Main.layoutManager.monitors.map(m => m.width * m.height));
        this._step = STEPS.findIndex(step => this._pixels * cost(step) <= START_PIXELS);
        if (this._step < 0)
            this._step = STEPS.length - 1;
        this._floor = 0;

        this._frames = Main.layoutManager.monitors.map(monitor => {
            const frame = new Clutter.Actor({
                x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
                clip_to_allocation: true,
            });
            this._cover.add_child(frame);
            return {frame, monitor, scenes: []};
        });
        const {backend} = global;
        const software = !backend.is_rendering_hardware_accelerated();
        if (software)
            this._step = STEPS.length - 2;
        if (software || backend.is_headless?.())
            this._cover.add_child(new Pace({width: 1, height: 1}));

        if (this._mixed) {
            for (const shader of this._atlas.rehearsal(this._first.renderer)) {
                const dot = new St.Widget({width: 1, height: 1, style: 'background-color: #000000;'});
                dot.add_effect(shader);
                this._frames[0].frame.add_child(dot);
            }
        }
        this._flown = this._speed = this._drawn = 0;
        this._play(this._first);
        if (this._clockWanted)
            this._addClock();

        this._timeline = new Clutter.Timeline({actor: this._cover, duration: 3600 * 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._tick());

        // Input is taken over last, when everything else has worked.
        this._grab = Main.pushModal(this._cover, {actionMode: Shell.ActionMode.NONE});
        // Only GNOME on X11 (Ubuntu 24.04) can fail to get the input.
        if (this._grab.get_seat_state && this._grab.get_seat_state() !== Clutter.GrabState.ALL)
            throw new Error('another program holds the keyboard or the mouse');

        this._timeline.start();
        this._hideCursor();
    }

    // The first pictures take the longest: the graphics card gets to know the
    // maps and the shaders. Only then the show becomes visible.
    _raiseCurtain() {
        this._begun = now();
        this._cover.ease({opacity: 255, duration: FADE_IN, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD});
        this._clock?.ease({opacity: 255, delay: 1200, duration: 1800, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    get age() {
        return now() - this._begun;
    }

    _nextPlace() {
        if (!this._mixed)
            return this._place;
        const others = Atlas.names.filter(name => name !== this._place);
        const fewest = Math.min(...others.map(name => this._visits[name] ?? 0));
        const fresh = others.filter(name => (this._visits[name] ?? 0) === fewest);
        return fresh[GLib.random_int_range(0, fresh.length)];
    }

    // Starts a flight on every monitor, dissolving from the one before.
    _play(loaded) {
        this._place = loaded.name;
        const index = this._visits[loaded.name] ?? 0;
        this._visits[loaded.name] = index + 1;
        this._takenOff = this._flown;
        this._next = null;
        // Clouds and waves are different every time. Only the first flight over
        // the hills has to look like the wallpaper.
        const weather = this._frames[0].scenes.length === 0 && loaded.name === 'hills' ? 0 : GLib.random_int_range(0, 20000);
        this._recall(loaded.renderer);

        for (const f of this._frames) {
            const scene = new Scene(this._atlas, loaded, index, this._dark, weather, f.frame, f.monitor);
            scene.since = this._flown;
            scene.setSize(STEPS[this._step][1]);
            scene.draw(0);
            const old = [...f.scenes];
            f.scenes.push(scene);
            if (this._clock?.get_parent() === f.frame)
                f.frame.set_child_above_sibling(this._clock, null);
            if (old.length === 0)
                continue;
            scene.actor.opacity = 0;
            scene.actor.ease({
                opacity: 255,
                duration: CROSS_FADE,
                mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                onComplete: () => {
                    f.scenes = f.scenes.filter(s => !old.includes(s));
                    old.forEach(s => s.actor.destroy());
                    if (this._frames.every(({scenes}) => scenes.length === 1))
                        this._atlas.keepOnly(this._place);
                },
            });
        }
    }

    _tick() {
        try {
            this._draw();
        } catch (e) {
            console.warn(`Nilgiri: the screensaver stopped: ${e.message}\n${e.stack}`);
            this._leave();
        }
    }

    _draw() {
        // The timeline knows when a frame will be on the screen, which makes
        // the motion more even than looking at a clock.
        const time = this._timeline.get_elapsed_time() / 1000;
        const passed = Math.max(0, Math.min(0.25, time - (this._lastTime ?? time)));
        this._lastTime = time;
        // The camera waits until the curtain rises. It stays down if the user
        // came back in the meantime.
        if (!this._landing && this._drawn < REHEARSAL && ++this._drawn === REHEARSAL)
            this._raiseCurtain();
        const wanted = this._landing ? 0 : 1;
        if (this._drawn === REHEARSAL)
            this._speed += (wanted - this._speed) * (1 - Math.exp(-passed / (this._landing ? LANDING : TAKE_OFF)));
        this._flown += passed * this._speed;

        const [every] = STEPS[this._step];
        const beat = every * Math.max(1, Math.round(this._refreshRate() / 60));
        this._beat = ((this._beat ?? -1) + 1) % beat;
        if (this._beat !== 0)
            return;

        const fading = this._frames.some(({scenes}) => scenes.length > 1);
        for (const {scenes} of this._frames) {
            scenes.forEach((scene, i) => {
                // While two pictures dissolve, a slow card only moves the new one.
                if (i === scenes.length - 1 || this._step < 3)
                    scene.draw(this._flown - scene.since);
            });
        }

        this._afterPicture?.();
        this._afterPicture = null;
        const left = this._frames[0].scenes.at(-1).flight.duration - (this._flown - this._takenOff);
        if (left < LOAD_AHEAD && !this._next) {
            this._next = this._nextPlace();
            // One slice of work after each picture keeps the flight smooth.
            const pause = () => new Promise(resolve => (this._afterPicture = resolve));
            this._atlas.load(this._next, pause).then(loaded => (this._ready = loaded), e => {
                if (this._cover)
                    console.warn(`Nilgiri: the next flight could not be loaded: ${e.message}`);
            });
        }
        if (left < CROSS_FADE / 1000 && this._ready && !fading && !this._landing) {
            const loaded = this._ready;
            this._ready = null;
            this._play(loaded);
        }
        this._adapt(beat / this._refreshRate(), fading);
    }

    // Watches how evenly the pictures arrive. Too slow: take a lighter step at
    // once. Calm for a while: try a better one, and never again if it fails.
    // At the start it decides faster, but the graphics card is still waking up
    // then, so nothing is ruled out for good.
    _adapt(wanted, fading) {
        const time = now();
        const gap = time - (this._lastFrame ?? time);
        this._lastFrame = time;
        if (fading || this._landing || this._drawn < REHEARSAL) {
            this._gaps = [];
            return;
        }
        const early = this.age < SETTLE;
        this._gaps ??= [];
        this._gaps.push(gap);
        if (this._gaps.reduce((sum, g) => sum + g, 0) < (early ? 0.3 : 1) || this._gaps.length < 4)
            return;
        // The middle value ignores single hiccups.
        const typical = this._gaps.sort((x, y) => x - y)[this._gaps.length >> 1];
        this._gaps = [];

        if (typical > wanted * 1.4) {
            this._calm = 0;
            const room = cost(STEPS[this._step]) * wanted / typical;
            let step = Math.min(this._step + 1, STEPS.length - 1);
            if (!early)
                this._floor = step;
            while (step < STEPS.length - 1 && cost(STEPS[step]) > room)
                step++;
            this._setStep(step);
        } else if (++this._calm >= CALM && this._step > this._floor) {
            this._calm = 0;
            this._setStep(this._step - 1);
        }
    }

    _setStep(step) {
        if (step !== this._step) {
            this._step = step;
            this._frames.forEach(({scenes}) => scenes.forEach(s => s.setSize(STEPS[step][1])));
        }
        learned.set(`${this._kind}:${this._pixels}`, [this._step, this._floor]);
    }

    _recall(kind) {
        this._kind = kind;
        this._calm = 0;
        this._gaps = [];
        const known = learned.get(`${kind}:${this._pixels}`);
        this._floor = known ? known[1] : 0;
        if (known)
            this._step = known[0];
    }

    _refreshRate() {
        const rates = global.stage.peek_stage_views?.().map(view => view.get_refresh_rate()) ?? [];
        return rates.length > 0 ? Math.max(20, Math.min(...rates)) : 60;
    }

    _addClock() {
        const primary = this._frames[Main.layoutManager.primaryIndex] ?? this._frames[0];
        this._clock = new St.Widget({
            style_class: 'nilgiri-saver-clock', opacity: 0,
            layout_manager: new Clutter.BoxLayout({orientation: Clutter.Orientation.VERTICAL}),
        });
        this._date = new St.Label({style_class: 'nilgiri-saver-date', x_align: Clutter.ActorAlign.CENTER});
        this._time = new St.Label({style_class: 'nilgiri-saver-time', x_align: Clutter.ActorAlign.CENTER});
        // The text grows with the screen, like on a phone or a wall clock.
        const size = primary.monitor.height / 1080;
        this._date.style = `font-size: ${Math.round(27 * size)}px;`;
        this._time.style = `font-size: ${Math.round(128 * size)}px;`;
        this._time.translation_y = Math.round(-14 * size);
        this._clock.add_child(this._date);
        this._clock.add_child(this._time);
        this._across = new Clutter.AlignConstraint({source: primary.frame, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.5});
        this._down = new Clutter.AlignConstraint({source: primary.frame, align_axis: Clutter.AlignAxis.Y_AXIS, factor: 0.07});
        this._clock.add_constraint(this._across);
        this._clock.add_constraint(this._down);
        primary.frame.add_child(this._clock);

        const twelve = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).get_string('clock-format') === '12h';
        const update = () => {
            const time = GLib.DateTime.new_now_local();
            this._time.text = time.format(twelve ? '%-I:%M' : '%H:%M');
            this._date.text = time.format('%A, %-d %B');
            // Moves a little every minute so nothing burns into the screen.
            this._across.factor = 0.5 + 0.004 * Math.sin(time.get_minute() * 1.9);
            this._down.factor = 0.07 + 0.006 * Math.cos(time.get_minute() * 1.3);
        };
        update();
        this._clockTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    // GNOME stops sending mouse events while the cursor is hidden, unless it
    // is asked not to. The mouse has to be able to end the show.
    _hideCursor() {
        this._seat = global.stage.get_context?.().get_backend().get_default_seat() ??
            Clutter.get_default_backend().get_default_seat();
        this._seat.inhibit_unfocus();
        this._tracker = global.backend.get_cursor_tracker?.() ??
            Meta.CursorTracker.get_for_display(global.display);
        if (this._tracker.inhibit_cursor_visibility)
            this._tracker.inhibit_cursor_visibility();
        else
            this._tracker.set_pointer_visible(false);
    }

    _showCursor() {
        const {_tracker: tracker, _seat: seat} = this;
        this._tracker = this._seat = null;
        if (tracker?.uninhibit_cursor_visibility)
            tracker.uninhibit_cursor_visibility();
        else
            tracker?.set_pointer_visible(true);
        seat?.uninhibit_unfocus();
    }

    _onEvent(event) {
        switch (event.type()) {
        case Clutter.EventType.MOTION: {
            const [x, y] = event.get_coords();
            if (!this._pointer || this.age < 0.7)
                this._pointer = [x, y];
            if (Math.hypot(x - this._pointer[0], y - this._pointer[1]) > NUDGE)
                this._leave();
            break;
        }
        case Clutter.EventType.KEY_PRESS:
        case Clutter.EventType.BUTTON_PRESS:
        case Clutter.EventType.SCROLL:
        case Clutter.EventType.TOUCH_BEGIN:
        case Clutter.EventType.TOUCHPAD_SWIPE:
        case Clutter.EventType.TOUCHPAD_PINCH:
        case Clutter.EventType.TOUCHPAD_HOLD:
            this._leave();
            break;
        }
        return Clutter.EVENT_STOP;
    }

    // The cover is still busy delivering the event that woke us, so it is
    // taken away a moment later.
    _leave() {
        if (this._leaving)
            return;
        this._leaving = GLib.idle_add(GLib.PRIORITY_HIGH, () => {
            this._leaving = 0;
            this._onInput();
            return GLib.SOURCE_REMOVE;
        });
    }

    // The end of a show nobody interrupted: go dark, then stop drawing.
    goDark(then) {
        let waiting = this._frames.length;
        for (const {frame} of this._frames) {
            frame.ease({
                opacity: 0,
                duration: GO_DARK,
                mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                onComplete: () => {
                    if (--waiting > 0)
                        return;
                    this._timeline?.stop();
                    then();
                },
            });
        }
    }

    release() {
        const grab = this._grab;
        this._grab = null;
        if (grab)
            Main.popModal(grab);
    }

    fadeOut() {
        this.release();
        this._showCursor();
        this._landing = true;
        const cover = this._cover;
        cover.reactive = false;
        cover.remove_all_transitions();
        cover.ease({
            opacity: 0,
            duration: FADE_OUT,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this.destroy(),
        });
    }

    destroy() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        if (this._cover)
            this._takeDown();
        this._first = this._ready = this._afterPicture = null;
        this._atlas.destroy();
    }

    _takeDown() {
        this.release();
        this._showCursor();
        if (this._leaving)
            GLib.source_remove(this._leaving);
        this._leaving = 0;
        if (this._clockTimer)
            GLib.source_remove(this._clockTimer);
        this._clockTimer = 0;
        this._timeline?.stop();
        this._timeline = null;
        this._cover.destroy();
        this._cover = null;
        this._frames = [];
    }
}

export class Saver {
    constructor(extension, settings) {
        this._extension = extension;
        this._settings = settings;
    }

    enable() {
        this._idle = global.backend.get_core_idle_monitor();
        this._session = new Gio.Settings({schema_id: 'org.gnome.desktop.session'});
        this._locking = new Gio.Settings({schema_id: 'org.gnome.desktop.screensaver'});
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._settings.connectObject(
            'changed::saver-enabled', () => this._arm(),
            'changed::saver-delay', () => this._arm(),
            'changed::preview', () => this._preview(), this);
        this._session.connectObject('changed::idle-delay', () => this._arm(), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._end({fade: false}), this);
        this._arm();
    }

    disable() {
        this._disarm();
        this._end({fade: false});
        this._settings.disconnectObject(this);
        this._session.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        this._idle = this._session = this._locking = this._interface = null;
    }

    // Seconds of idle time before the show. It has to begin before GNOME
    // blanks the screen, or nobody would ever see it.
    get _delay() {
        const wanted = this._settings.get_uint('saver-delay');
        const blank = this._session.get_uint('idle-delay');
        return blank > 0 ? Math.min(wanted, Math.max(blank - 10, Math.ceil(blank * 0.7))) : wanted;
    }

    _arm() {
        this._disarm();
        if (this._settings.get_boolean('saver-enabled'))
            this._watch = this._idle.add_idle_watch(this._delay * 1000, () => this._onIdle());
    }

    _disarm() {
        if (this._watch)
            this._idle.remove_watch(this._watch);
        this._watch = 0;
        if (this._retry)
            GLib.source_remove(this._retry);
        this._retry = 0;
    }

    async _onIdle() {
        const allowed = await this._allowed();
        // Things may have changed while we were asking.
        if (!this._idle || this._show || !this._settings.get_boolean('saver-enabled'))
            return;
        if (this._idle.get_idletime() < this._delay * 1000 - 500)
            return;
        if (allowed) {
            this._begin(this._settings.get_string('saver-scene'), true);
        } else if (!this._retry) {
            // A film may end while nobody touches the keyboard: look again.
            this._retry = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => {
                this._retry = 0;
                this._onIdle();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    async _allowed() {
        const {sessionMode, layoutManager, overview} = Main;
        if (sessionMode.isLocked || sessionMode.isGreeter)
            return false;
        if (Main.modalCount > 0 && !overview.visible)
            return false;
        if (layoutManager.monitors.some(monitor => monitor.inFullscreen))
            return false;
        const software = this._settings.get_boolean('software-rendering');
        if (software && !this._settings.get_boolean('allow-software-rendering'))
            return false;
        // GNOME turns animations off by itself when there is no graphics
        // card. In that case ask what the user has chosen.
        const animated = software
            ? this._interface.get_boolean('enable-animations')
            : St.Settings.get().enable_animations;
        if (!animated)
            return false;

        const [inhibited, onBattery, profile] = await Promise.all([
            call(Gio.DBus.session, 'org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager',
                'IsInhibited', new GLib.Variant('(u)', [INHIBIT_IDLE])).then(([value]) => value, () => false),
            property('org.freedesktop.UPower', '/org/freedesktop/UPower', 'org.freedesktop.UPower', 'OnBattery'),
            property('net.hadess.PowerProfiles', '/net/hadess/PowerProfiles', 'net.hadess.PowerProfiles', 'ActiveProfile'),
        ]);
        if (inhibited || profile === 'power-saver')
            return false;
        return !onBattery || this._settings?.get_boolean('saver-on-battery');
    }

    _preview() {
        const scene = this._settings.get_string('preview');
        if (!scene)
            return;
        this._settings.set_string('preview', '');
        if (!this._show && (scene === 'shuffle' || Atlas.names.includes(scene)))
            this._begin(scene, false);
    }

    async _begin(scene, idle) {
        const show = new Show(this._extension, {
            scene,
            clock: this._settings.get_boolean('saver-clock'),
            onInput: () => this._wake(),
        });
        this._show = show;
        this._fromIdle = idle;
        // Until the show is visible, any input simply calls it off.
        if (idle)
            this._back = this._idle.add_user_active_watch(() => this._end({fade: false}));
        try {
            await show.prepare();
            if (this._show !== show)
                return;
            this._stopWatchingUser();
            show.start();
        } catch (e) {
            if (this._show === show) {
                this._end({fade: false});
                console.warn(`Nilgiri: the screensaver could not start: ${e.message}\n${e.stack}`);
            }
            return;
        }
        if (!idle)
            return;

        // While the show runs the screen has to stay on. If blanking is
        // switched off in GNOME's settings, the show goes on until you return.
        this._inhibit();
        if (this._session.get_uint('idle-delay') > 0) {
            this._limit = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._settings.get_uint('saver-duration'), () => {
                this._limit = 0;
                this._show?.goDark(() => this._handOver());
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _stopWatchingUser() {
        if (this._back)
            this._idle?.remove_watch(this._back);
        this._back = 0;
    }

    get _lockEnabled() {
        return this._locking.get_boolean('lock-enabled');
    }

    // Nobody came back: GNOME's own blank screen takes over. It switches the
    // monitors off soon after, and locks if that is what the user has set.
    _handOver() {
        const show = this._show;
        if (show && Main.screenShield) {
            try {
                show.release();
                if (this._lockEnabled)
                    Main.screenShield.lock(false);
                else
                    Main.screenShield.activate(false);
            } finally {
                this._end({fade: false});
            }
        } else {
            this._uninhibit();
        }
    }

    _wake() {
        if (!this._show)
            return;
        const lock = this._fromIdle && Main.screenShield && !Main.screenShield.locked && this._lockEnabled &&
            this._show.age > Math.max(GRACE, this._locking.get_uint('lock-delay'));
        if (lock) {
            // Lock first, then lift the cover, so the desktop never shows.
            // Locking switches extensions off, which may already end the show.
            try {
                this._show.release();
                Main.screenShield.lock(false);
            } finally {
                this._end({fade: false});
            }
        } else {
            this._end({fade: true});
        }
    }

    _end({fade}) {
        this._stopWatchingUser();
        if (this._limit)
            GLib.source_remove(this._limit);
        this._limit = 0;
        this._uninhibit();
        const show = this._show;
        this._show = null;
        if (fade)
            show?.fadeOut();
        else
            show?.destroy();
    }

    async _inhibit() {
        this._wantInhibit = true;
        try {
            const [cookie] = await call(Gio.DBus.session, 'org.gnome.SessionManager', '/org/gnome/SessionManager',
                'org.gnome.SessionManager', 'Inhibit',
                new GLib.Variant('(susu)', ['nilgiri-screensaver', 0, 'The screensaver is showing', INHIBIT_IDLE]));
            this._cookie = cookie;
            if (!this._wantInhibit)
                this._uninhibit();
        } catch (e) {
            console.warn(`Nilgiri: could not keep the screen on: ${e.message}`);
        }
    }

    _uninhibit() {
        this._wantInhibit = false;
        if (!this._cookie)
            return;
        call(Gio.DBus.session, 'org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager',
            'Uninhibit', new GLib.Variant('(u)', [this._cookie])).catch(() => {});
        this._cookie = 0;
    }
}
