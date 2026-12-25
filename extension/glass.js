// Puts a live pane of glass behind the dock, the top bar, menus,
// notifications and the volume and window switcher pop-ups.
//
// Each pane is an actor right behind the surface it belongs to. It holds a
// clone of the desktop, blurs it, and runs the result through glass.frag,
// which bends, tints and lights it.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BoxPointer} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {OsdWindow} from 'resource:///org/gnome/shell/ui/osdWindow.js';
import {SwitcherPopup} from 'resource:///org/gnome/shell/ui/switcherPopup.js';

import {createShader, readText} from './shader.js';

// veil: how much the background is evened out for what sits on top, for
//       light and for dark glass.
// blur: radius in pixels at the solid and at the clear end of the slider.
const KINDS = {
    dock: {veil: [0.56, 0.76], lens: 1.0, shadow: 0.24, blur: [40, 5]},
    menu: {veil: [1, 1], lens: 1.0, shadow: 0.24, blur: [60, 12]},
    popup: {veil: [1, 1], lens: 1.0, shadow: 0.24, blur: [56, 12]},
    bar: {veil: [1, 1], lens: 0.3, shadow: 0.06, blur: [48, 14], rim: 0.25, strip: true},
};
const MARGIN = 32; // room around a pane for its shadow, in interface pixels

const mix = (a, b, k) => a + (b - a) * k;

function keepLayoutInside(actor) {
    if (actor.set_no_layout)
        actor.set_no_layout(true);
    else
        actor.set_flags(Clutter.ActorFlags.NO_LAYOUT);
}

function find(actor, test) {
    if (test(actor))
        return actor;
    for (const child of actor.get_children()) {
        const hit = find(child, test);
        if (hit)
            return hit;
    }
    return null;
}

// Menus lay out their own children by hand and do not know about the pane.
// This constraint changes nothing; it only tells the pane, in the middle of
// GNOME's layout pass, that its neighbour is being laid out.
const Companion = GObject.registerClass({
    GTypeName: 'Nilgiri_Companion',
}, class Companion extends Clutter.Constraint {
    constructor(pane) {
        super();
        this._pane = pane;
    }

    vfunc_update_allocation(_neighbour, box) {
        this._pane?.keepPlace(box);
    }
});

const GlassPane = GObject.registerClass({
    GTypeName: 'Nilgiri_GlassPane',
}, class GlassPane extends Clutter.Actor {
    constructor(kind, shaderText) {
        super({name: 'nilgiriGlass', reactive: false, clip_to_allocation: true});
        this.kind = KINDS[kind];
        this._dark = 0;
        this._radius = 0;
        this._clarity = 0;
        this._shader = createShader('Glass', shaderText);
        this.add_effect(this._shader);
    }

    // Inside: the pane is the lowest child of `parent` and moves, scales and
    // fades with it. Used for menus and pop-ups.
    attachInside(parent, anchor) {
        this._anchor = anchor;
        parent.insert_child_at_index(this, 0);
        this._build();

        // Its place depends on every actor between the parent and the anchor.
        for (let a = anchor; a && a !== parent; a = a.get_parent()) {
            a.connectObject('notify::allocation', () => this.place(), this);
            if (a.get_parent() === parent) {
                this._neighbour = a;
                this._companion = new Companion(this);
                a.add_constraint(this._companion);
            }
        }
        // A surface that is already on screen gets its pane in this very
        // frame. Reading the allocation finishes any layout still waiting.
        if (anchor.mapped && anchor.allocation)
            this.place();
    }

    // Beneath: the pane lies under `chrome` (the dock or the top bar) and
    // follows the anchor frame by frame. The dock clips its own children, so
    // a pane inside it could not have a shadow.
    attachBeneath(chrome, anchor, monitor) {
        this._anchor = anchor;
        this._chrome = chrome;
        this._follows = true;
        this._holder = new Clutter.Actor({
            name: 'nilgiriGlassHolder', clip_to_allocation: true,
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
        });
        chrome.get_parent().insert_child_below(this._holder, chrome);
        this._holder.add_child(this);
        this._build();
        this._bindings = [
            chrome.bind_property('visible', this._holder, 'visible', GObject.BindingFlags.SYNC_CREATE),
            chrome.bind_property('opacity', this._holder, 'opacity', GObject.BindingFlags.SYNC_CREATE),
            anchor.bind_property('mapped', this, 'visible', GObject.BindingFlags.SYNC_CREATE),
        ];
        anchor.connectObject('notify::allocation', () => this.place(), this);
        this.place();
    }

    // The only way to remove a pane. An actor must never destroy the parent
    // it is still inside: Clutter stops the whole desktop if that happens. So
    // the holder goes, and takes the pane with it.
    discard() {
        this._bindings?.forEach(binding => binding.unbind());
        this._bindings = null;
        if (this._companion && this._neighbour?.get_constraints().includes(this._companion))
            this._neighbour.remove_constraint(this._companion);
        this._companion = this._neighbour = null;
        (this._holder ?? this).destroy();
    }

    _build() {
        this._blur = new Shell.BlurEffect({name: 'blur', mode: Shell.BlurMode.ACTOR, brightness: 1, radius: 1});
        this._view = new Clutter.Actor({clip_to_allocation: true});
        // The desktop changes all the time. That must never disturb the
        // layout of the menu this pane lives in.
        keepLayoutInside(this._view);
        this._view.add_effect(this._blur);
        this.add_child(this._view);
        this._clone = new Clutter.Clone();
        this._view.add_child(this._clone);
        this.connect('notify::mapped', () => this._syncSource());
    }

    // What to show through the glass. As long as a window has a visible copy,
    // GNOME lets its app draw at full speed even when it is covered. The dock
    // is there all day, so it shows `windows` only while one is beneath it.
    setSource(source, windows = null) {
        this._source = source;
        this._windowSource = windows;
        if (windows && !this._windows) {
            this._windows = new Clutter.Clone({visible: false});
            this._view.add_child(this._windows);
        }
        this._syncSource();
    }

    _syncSource() {
        // A hidden pane lets go of the desktop, so it costs nothing.
        for (const [clone, source] of [[this._clone, this._source], [this._windows, this._windowSource]]) {
            const wanted = this.mapped ? source : null;
            if (clone && clone.source !== wanted)
                clone.source = wanted;
        }
    }

    _hasWindowBeneath(x, y) {
        const {allocation} = this._anchor;
        const right = x + allocation.get_width(), bottom = y + allocation.get_height();
        return global.get_window_actors().some(actor => actor.visible &&
            actor.x < right && actor.x + actor.width > x && actor.y < bottom && actor.y + actor.height > y &&
            actor.meta_window?.window_type !== Meta.WindowType.DESKTOP);
    }

    _targetBox() {
        const parent = this.get_parent();
        const {allocation} = this._anchor;
        const width = allocation.get_width(), height = allocation.get_height();
        let x = 0, y = 0;
        if (!this._follows) {
            for (let a = this._anchor; a && a !== parent; a = a.get_parent()) {
                x += a.allocation.x1;
                y += a.allocation.y1;
            }
        }
        return this._around(x, y, width, height);
    }

    _around(x, y, width, height) {
        const m = this._margin();
        const side = this.kind.strip ? 0 : m;
        return new Clutter.ActorBox({x1: x - side, y1: y - side, x2: x + width + side, y2: y + height + m});
    }

    _unit() {
        return St.ThemeContext.get_for_stage(global.stage).scale_factor;
    }

    _margin() {
        return MARGIN * this._unit();
    }

    place() {
        if (this._anchor.has_allocation())
            this.allocate(this._targetBox());
    }

    // Called in the middle of a layout pass, when the anchor may not have its
    // turn yet. If it has been shown before, its last place is still right;
    // if not, it is about to report its first one, which leads to place().
    keepPlace(neighbour) {
        if (!this.get_stage())
            return;
        let box = this._box;
        if (!box) {
            const {x1, x2} = this._anchor.allocation;
            box = Number.isFinite(x1) && x2 > x1
                ? this._targetBox()
                : this._around(neighbour.x1, neighbour.y1, neighbour.get_width(), neighbour.get_height());
        }
        this.allocate(box);
    }

    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    // Whatever box a parent offers, a pane always covers its anchor.
    vfunc_allocate(offered) {
        const box = this._anchor?.has_allocation() ? this._targetBox() : this._box ?? offered;
        this.set_allocation(box);
        if (!this._view)
            return;
        this._box = box;
        this._view.allocate(new Clutter.ActorBox({x1: 0, y1: 0, x2: box.get_width(), y2: box.get_height()}));
        this._clone.allocate_preferred_size(0, 0);
        this._windows?.allocate_preferred_size(0, 0);
        this.refresh();
    }

    setLook({dark, radius, clarity}) {
        if (this._dark === dark && this._radius === radius && this._clarity === clarity)
            return;
        this._dark = dark;
        this._radius = radius;
        this._clarity = clarity;
        this.refresh();
    }

    setShown(shown) {
        this._view.visible = shown;
        this._shader.enabled = shown;
    }

    refresh() {
        if (!this._box)
            return;
        const {kind} = this;
        const unit = this._unit(), m = this._margin();
        const width = this._box.get_width(), height = this._box.get_height();
        // Only the lower edge of the top bar shows; the rest lies off screen.
        const box = kind.strip
            ? [-4 * m, -4 * m, width + 8 * m, height + 3 * m]
            : [m, m, width - 2 * m, height - 2 * m];
        const radius = Math.max(0, Math.min(this._radius, box[2] / 2, box[3] / 2));

        this._shader.uniform('u_pane', width, height);
        this._shader.uniform('u_box', ...box);
        this._shader.uniform('u_radius', radius);
        this._shader.uniform('u_unit', unit);
        this._shader.uniform('u_texel', 1 / Math.max(this.get_resource_scale(), 1));
        this._shader.uniform('u_dark', this._dark);
        this._shader.uniform('u_clear', this._clarity);
        this._shader.uniform('u_veil', kind.veil[this._dark]);
        this._shader.uniform('u_lens', kind.lens);
        this._shader.uniform('u_rim', kind.rim ?? 1);
        this._shader.uniform('u_shadow', kind.shadow * (this._dark ? 1.6 : 1));
        this._shader.queue_repaint();
        this._blur.radius = Math.round(mix(...kind.blur, this._clarity ** 0.6) * unit);
    }

    // Runs right before each frame is painted, when all positions are final.
    sync() {
        if (!this.mapped)
            return;
        // A last look in case GNOME moved something without telling. The
        // layout for this frame is over, so ask for another one as well.
        if (this._anchor.has_allocation()) {
            const wanted = this._targetBox();
            if (!this.has_allocation() || !this._box?.equal(wanted)) {
                this.allocate(wanted);
                this.queue_relayout();
            }
        }
        if (this._follows) {
            // The dock changes its place among its neighbours now and then.
            if (this._chrome.get_previous_sibling() !== this._holder)
                this._holder.get_parent().set_child_below_sibling(this._holder, this._chrome);
            const [ax, ay] = this._anchor.get_transformed_position();
            const tx = ax - this._holder.x, ty = ay - this._holder.y;
            if (this.translation_x !== tx || this.translation_y !== ty)
                this.set_translation(tx, ty, 0);
            if (this._windows) {
                const beneath = this._hasWindowBeneath(ax, ay);
                if (this._windows.visible !== beneath)
                    this._windows.visible = beneath;
            }
        }
        const [x, y] = this.get_transformed_position();
        for (const clone of [this._clone, this._windows]) {
            if (clone && (Math.abs(clone.translation_x + x) > 0.05 || Math.abs(clone.translation_y + y) > 0.05))
                clone.set_translation(-x, -y, 0);
        }
    }
});

export class Glass {
    constructor(extension, settings) {
        this._settings = settings;
        this._shaderText = readText(`${extension.path}/glass.frag`);
        this._panes = new Map(); // anchor -> pane
        this._hosts = new Map(); // background of a dock -> that dock
        this._injections = new InjectionManager();
    }

    enable() {
        const {layoutManager, messageTray, overview} = Main;
        const glass = this;

        // The window layer reports no size of its own, and a clone of
        // something without a size stays empty.
        const {window_group: windows, stage} = global;
        const fit = () => windows.set_size(stage.width, stage.height);
        fit();
        stage.connectObject('notify::width', fit, 'notify::height', fit, this);

        global.stage.connectObject('before-paint', () => this._panes.forEach(pane => pane.sync()), this);
        this._settings.connectObject('changed::glass-clarity', () => this._restyle(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject('changed', () => this._restyle(), this);

        this._addBar();
        this._addDocks();
        layoutManager.connectObject('monitors-changed', () => {
            [...this._panes.values()].filter(pane => pane.fixed).forEach(pane => pane.discard());
            this._addBar();
            this._addDocks();
            this._syncOverview(overview.visible && !overview.closing);
        }, this);
        layoutManager.uiGroup.connectObject('child-added', (_group, child) => {
            if (child.name !== 'dashtodockContainer')
                return;
            this._addDocks();
            this._syncOverview(overview.visible && !overview.closing);
        }, this);

        // The overview has its own dark background, where the dock and the top
        // bar already have a look that fits.
        overview.connectObject(
            'showing', () => this._syncOverview(true),
            'hiding', () => this._syncOverview(false),
            'hidden', () => this._syncOverview(false), this);
        this._syncOverview(overview.visible && !overview.closing);

        // Menus get their pane the first time they open.
        this._injections.overrideMethod(BoxPointer.prototype, 'open', original => function (...args) {
            glass._attempt(() => {
                const content = this.bin?.get_child();
                if (content?.has_style_class_name?.('popup-menu-content'))
                    glass._dress(this, content, 'menu');
            });
            return original.apply(this, args);
        });
        this._injections.overrideMethod(OsdWindow.prototype, 'show', original => function (...args) {
            glass._attempt(() => this._hbox && glass._dress(this, this._hbox, 'popup'));
            return original.apply(this, args);
        });
        this._injections.overrideMethod(SwitcherPopup.prototype, 'show', original => function (...args) {
            const shown = original.apply(this, args);
            if (shown !== false)
                glass._attempt(() => this._switcherList && glass._dress(this, this._switcherList, 'popup'));
            return shown;
        });
        messageTray._bannerBin?.connectObject('child-added', (bin, child) => {
            if (child.has_style_class_name?.('notification-banner'))
                this._attempt(() => this._dress(bin, child, 'popup'));
        }, this);
    }

    disable() {
        this._injections.clear();
        global.stage.disconnectObject(this);
        global.window_group.set_size(-1, -1);
        this._settings.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        Main.layoutManager.uiGroup.disconnectObject(this);
        Main.overview.disconnectObject(this);
        Main.messageTray._bannerBin?.disconnectObject(this);
        for (const pane of [...this._panes.values()])
            pane.discard();
        this._panes.clear();
        this._hosts.clear();
    }

    // Glass is decoration. If GNOME changes something underneath, the menu
    // still has to open, so problems are logged and never passed on.
    _attempt(action) {
        try {
            action();
        } catch (e) {
            console.warn(`Nilgiri: no glass here: ${e.message}\n${e.stack}`);
        }
    }

    _addBar() {
        this._attempt(() => {
            const {panelBox, primaryMonitor} = Main.layoutManager;
            if (primaryMonitor) {
                this._dress(panelBox, Main.panel, 'bar', {monitor: primaryMonitor});
            }
        });
    }

    _addDocks() {
        for (const dock of Main.layoutManager.uiGroup.get_children()) {
            if (dock.name !== 'dashtodockContainer')
                continue;
            this._attempt(() => {
                const background = find(dock, a => a.has_style_class_name?.('dash-background'));
                const monitor = Main.layoutManager.monitors[dock.monitorIndex] ?? Main.layoutManager.primaryMonitor;
                if (background && monitor && !this._panes.has(background))
                    this._dress(dock, background, 'dock', {monitor});
            });
        }
    }

    // With a monitor, the pane goes beneath `host`, otherwise inside it.
    _dress(host, anchor, kind, {monitor = null} = {}) {
        let pane = this._panes.get(anchor);
        if (!pane) {
            pane = new GlassPane(kind, this._shaderText);
            pane.fixed = monitor !== null;
            this._panes.set(anchor, pane);
            if (kind === 'dock')
                this._hosts.set(anchor, host);
            pane.connect('destroy', () => {
                this._panes.delete(anchor);
                if (!pane.anchorGone) {
                    anchor.disconnectObject(pane);
                    this._undress(anchor);
                }
                this._hosts.delete(anchor);
            });
            anchor.connectObject(
                'destroy', () => {
                    pane.anchorGone = true;
                    pane.discard();
                },
                'style-changed', () => this._style(anchor, pane), pane);
            anchor.add_style_class_name('nilgiri-glass');
            if (monitor)
                pane.attachBeneath(host, anchor, monitor);
            else
                pane.attachInside(host, anchor);
            this._style(anchor, pane);
        }
        const {_backgroundGroup: wallpaper, overviewGroup} = Main.layoutManager;
        const windows = global.window_group;
        if (!pane.fixed)
            pane.setSource(Main.overview.visible ? overviewGroup : windows);
        else if (!wallpaper)
            pane.setSource(windows);
        else
            pane.setSource(wallpaper, kind === 'dock' ? windows : null);
        return pane;
    }

    _undress(anchor) {
        for (const actor of [anchor, this._hosts.get(anchor)]) {
            actor?.remove_style_class_name('nilgiri-glass');
            actor?.remove_style_class_name('nilgiri-glass-dark');
            actor?.remove_style_class_name('nilgiri-glass-dock');
        }
    }

    // Light text means the surface wants dark glass, whatever the theme.
    _style(anchor, pane) {
        const node = anchor.get_stage() ? anchor.get_theme_node() : null;
        if (!node || !anchor.has_style_class_name('nilgiri-glass'))
            return;
        const {red, green, blue} = node.get_foreground_color();
        const dark = red * 0.299 + green * 0.587 + blue * 0.114 > 140 ? 1 : 0;
        // The dock's buttons are next to its background, not inside it, so
        // the dock as a whole is told as well.
        const dock = this._hosts.get(anchor);
        dock?.add_style_class_name('nilgiri-glass-dock');
        for (const actor of [anchor, dock]) {
            if (!actor || dark === (actor.has_style_class_name('nilgiri-glass-dark') ? 1 : 0))
                continue;
            if (dark)
                actor.add_style_class_name('nilgiri-glass-dark');
            else
                actor.remove_style_class_name('nilgiri-glass-dark');
        }
        pane.setLook({
            dark,
            radius: pane.kind.strip ? 0 : node.get_border_radius(St.Corner.TOPLEFT),
            clarity: this._settings.get_double('glass-clarity'),
        });
    }

    _restyle() {
        this._panes.forEach((pane, anchor) => {
            this._style(anchor, pane);
            pane.refresh();
        });
    }

    _syncOverview(shown) {
        this._panes.forEach((pane, anchor) => {
            if (!pane.fixed)
                return;
            pane.setShown(!shown);
            if (shown) {
                this._undress(anchor);
            } else {
                anchor.add_style_class_name('nilgiri-glass');
                this._style(anchor, pane);
            }
        });
    }
}
