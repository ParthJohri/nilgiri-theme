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

import {createShader, readText} from './shader.js';

const SCENES = ['flight', 'monsoon', 'fireflies', 'silk'];
const GRACE = 10; // seconds, the same as GNOME's own fade before it locks
const SHUFFLE_EVERY = 150; // seconds
const FADE_IN = 1800, FADE_OUT = 320, CROSS_FADE = 2600, GO_DARK = 3000; // milliseconds
const NUDGE = 12; // pixels the pointer may drift without waking the screen
const INHIBIT_IDLE = 8; // GSM_INHIBITOR_FLAG_IDLE
const QUALITY = [1, 0.75, 0.58, 0.45, 0.33, 0.25];
const START_PIXELS = 1920 * 1200; // larger pictures start at a lower quality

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

// One running scene on one monitor.
class Scene {
    constructor(extension, name, frame, monitor, dark) {
        const folder = `${extension.path}/scenes`;
        const text = `${readText(`${folder}/common.glsl`)}\n${readText(`${folder}/${name}.frag`)}
vec4 picture(vec2 uv) { return vec4(clamp(scene(uv), 0.0, 1.0), 1.0); }`;

        this._monitor = monitor;
        this._started = now();
        // The flight always lifts off from the wallpaper. The others are
        // never twice the same.
        this._offset = name === 'flight' ? 0 : GLib.random_double_range(0, 600);
        this._shader = createShader(`Scene_${name}`, text);
        this._shader.uniform('u_night', dark ? 1 : 0);
        this._enlarge = createShader('Enlarge', ENLARGE);

        this.actor = new Clutter.Actor();
        this._picture = new St.Widget({style: 'background-color: #000000;'});
        this._picture.add_effect(this._shader);
        this.actor.add_child(this._picture);
        this.actor.add_effect(this._enlarge);
        frame.add_child(this.actor);
    }

    setQuality(quality) {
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
        this._shader.uniform('u_res', w * buffer, h * buffer);
    }

    tick(time) {
        this._shader.uniform('u_time', time - this._started + this._offset);
        this._shader.queue_repaint();
    }
}

// Covers all monitors and swallows input until the user is back.
class Show {
    constructor(extension, {scene, clock, onInput}) {
        this._extension = extension;
        this._shuffle = scene === 'shuffle';
        this._name = this._shuffle ? this._pick() : scene;
        this._clockWanted = clock;
        this._onInput = onInput;
        this._dark = St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;
        this._begun = now();
    }

    // Anything in here may throw. The caller then has to call destroy(),
    // which removes the cover and gives the input back in every case.
    start() {
        this._cover = new St.Widget({
            name: 'nilgiriSaver', style_class: 'nilgiri-saver', reactive: true, opacity: 0,
            width: global.stage.width, height: global.stage.height,
        });
        this._cover.connect('captured-event', (_actor, event) => this._onEvent(event));
        Main.layoutManager.uiGroup.add_child(this._cover);
        Main.layoutManager.uiGroup.set_child_above_sibling(this._cover, null);

        this._level = 0;
        const largest = Math.max(...Main.layoutManager.monitors.map(m => m.width * m.height));
        while (this._level < QUALITY.length - 1 && largest * QUALITY[this._level] ** 2 > START_PIXELS)
            this._level++;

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
            this._level = QUALITY.length - 2;
        if (software || backend.is_headless?.())
            this._cover.add_child(new Pace({width: 1, height: 1}));

        this._play(this._name);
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
        this._cover.ease({opacity: 255, duration: FADE_IN, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD});
    }

    get age() {
        return now() - this._begun;
    }

    _pick() {
        const others = SCENES.filter(name => name !== this._name);
        return others[GLib.random_int_range(0, others.length)];
    }

    _play(name) {
        this._changed = now();
        for (const f of this._frames) {
            const scene = new Scene(this._extension, name, f.frame, f.monitor, this._dark);
            scene.setQuality(QUALITY[this._level]);
            scene.tick(now());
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
                },
            });
        }
    }

    _tick() {
        try {
            this._draw();
        } catch (e) {
            console.warn(`Nilgiri: the screensaver stopped: ${e.message}`);
            this._leave();
        }
    }

    _draw() {
        const time = now();
        for (const {scenes} of this._frames)
            scenes.forEach(scene => scene.tick(time));

        if (this._shuffle && time - this._changed > SHUFFLE_EVERY) {
            this._name = this._pick();
            this._play(this._name);
        }

        this._adapt(time);
    }

    // If the graphics card cannot keep up, draw a smaller picture. It never
    // goes back up during a show, so the picture does not flip back and forth.
    _adapt(time) {
        const gap = time - (this._lastFrame ?? time);
        this._lastFrame = time;
        this._gaps ??= [];
        this._gaps.push(gap);
        const spent = this._gaps.reduce((sum, g) => sum + g, 0);
        if (spent < 1 || this._gaps.length < 4)
            return;
        // The middle value ignores single hiccups.
        const typical = this._gaps.sort((x, y) => x - y)[this._gaps.length >> 1];
        this._gaps = [];
        const wanted = 1 / Math.min(60, this._refreshRate());
        if (typical < wanted * 1.6 || this._level === QUALITY.length - 1)
            return;
        const room = QUALITY[this._level] ** 2 * wanted / typical;
        do
            this._level++;
        while (this._level < QUALITY.length - 1 && QUALITY[this._level] ** 2 > room);
        this._frames.forEach(({scenes}) => scenes.forEach(s => s.setQuality(QUALITY[this._level])));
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
        this._time = new St.Label({style_class: 'nilgiri-saver-time'});
        this._date = new St.Label({style_class: 'nilgiri-saver-date'});
        this._clock.add_child(this._time);
        this._clock.add_child(this._date);
        this._across = new Clutter.AlignConstraint({source: primary.frame, align_axis: Clutter.AlignAxis.X_AXIS, factor: 0.05});
        this._down = new Clutter.AlignConstraint({source: primary.frame, align_axis: Clutter.AlignAxis.Y_AXIS, factor: 0.93});
        this._clock.add_constraint(this._across);
        this._clock.add_constraint(this._down);
        primary.frame.add_child(this._clock);
        this._clock.ease({opacity: 255, delay: 1400, duration: 1600, mode: Clutter.AnimationMode.EASE_OUT_QUAD});

        const twelve = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).get_string('clock-format') === '12h';
        const update = () => {
            const time = GLib.DateTime.new_now_local();
            this._time.text = time.format(twelve ? '%-I:%M' : '%H:%M');
            this._date.text = time.format('%A, %-d %B');
            // Moves a little every minute so nothing burns into the screen.
            this._across.factor = 0.05 + 0.008 * Math.sin(time.get_minute() * 1.9);
            this._down.factor = 0.93 - 0.010 * Math.cos(time.get_minute() * 1.3);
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
        if (!this._cover)
            return;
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
        if (!this._show && (scene === 'shuffle' || SCENES.includes(scene)))
            this._begin(scene, false);
    }

    _begin(scene, idle) {
        const show = new Show(this._extension, {
            scene,
            clock: this._settings.get_boolean('saver-clock'),
            onInput: () => this._wake(),
        });
        try {
            show.start();
        } catch (e) {
            show.destroy();
            console.warn(`Nilgiri: the screensaver could not start: ${e.message}\n${e.stack}`);
            return;
        }
        this._show = show;
        this._fromIdle = idle;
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
