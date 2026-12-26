// The settings window: which screensaver, when it starts, how clear the glass is.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const SCENES = [
    ['shuffle', 'All Flights', 'Starts from the wallpaper, then travels on'],
    ['hills', 'Nilgiri Hills', 'Sunrise above a sea of clouds'],
    ['peaks', 'Kanchenjunga', 'First light on the Himalaya'],
    ['atolls', 'Coral Atolls', 'Reefs and small clouds, Maldives'],
    ['orbit', 'India at Night', 'From space, into the sunrise'],
];
const START = [1, 2, 3, 4, 5, 10, 15, 30];
const RUN = [5, 10, 20, 30, 60];

const minutes = n => n === 1 ? '1 minute' : `${n} minutes`;

const CSS = `
.nilgiri-scene { padding: 6px; border-radius: 16px; }
.nilgiri-scene picture { border-radius: 11px; }
.nilgiri-scene:checked { background-color: alpha(@accent_bg_color, 0.16); box-shadow: inset 0 0 0 2px @accent_bg_color; }
`;

export default class NilgiriPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(720, 780);

        const css = new Gtk.CssProvider();
        css.load_from_string?.(CSS) ?? css.load_from_data(CSS, -1);
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        window.add(this._screensaverPage(settings));
        window.add(this._glassPage(settings));
    }

    // Shown only where there is no graphics card to do the drawing.
    _softwareNotice(settings) {
        const group = new Adw.PreferencesGroup();
        const row = new Adw.SwitchRow({
            title: 'Use effects without graphics acceleration',
            subtitle: 'This computer draws everything with its processor, as virtual machines often do. The effects work, but will be slow.',
        });
        settings.bind('allow-software-rendering', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('software-rendering', group, 'visible', Gio.SettingsBindFlags.GET);
        group.add(row);
        return group;
    }

    _screensaverPage(settings) {
        const page = new Adw.PreferencesPage({title: 'Screensaver', icon_name: 'video-display-symbolic'});
        page.add(this._softwareNotice(settings));

        const preview = new Gtk.Button({label: 'Preview', valign: Gtk.Align.CENTER, tooltip_text: 'Move the mouse or press a key to come back'});
        preview.connect('clicked', () => settings.set_string('preview', settings.get_string('saver-scene')));
        const gallery = new Adw.PreferencesGroup({title: 'Scene', header_suffix: preview});
        gallery.add(this._gallery(settings));
        page.add(gallery);

        const when = new Adw.PreferencesGroup({title: 'When you are away'});
        const enabled = new Adw.SwitchRow({title: 'Show a screensaver'});
        settings.bind('saver-enabled', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
        when.add(enabled);

        const start = this._minutesRow(settings, 'saver-delay', 'Start after', START);
        const run = this._minutesRow(settings, 'saver-duration', 'Run for', RUN);
        run.subtitle = 'Then the screen turns off and locks, as set in the Power and Privacy settings';
        const session = new Gio.Settings({schema_id: 'org.gnome.desktop.session'});
        const explain = () => {
            const blank = session.get_uint('idle-delay');
            const early = blank > 0 && settings.get_uint('saver-delay') > blank - 10;
            start.subtitle = early
                ? `Your screen is set to turn off after ${minutes(Math.max(1, Math.round(blank / 60)))}, so it starts just before that`
                : '';
            run.sensitive = blank > 0 && settings.get_boolean('saver-enabled');
        };
        session.connect('changed::idle-delay', explain);
        settings.connect('changed::saver-delay', explain);
        settings.connect('changed::saver-enabled', explain);
        start._session = session;
        explain();
        settings.bind('saver-enabled', start, 'sensitive', Gio.SettingsBindFlags.GET);
        when.add(start);
        when.add(run);

        const clock = new Adw.SwitchRow({title: 'Show the time'});
        settings.bind('saver-clock', clock, 'active', Gio.SettingsBindFlags.DEFAULT);
        when.add(clock);
        const battery = new Adw.SwitchRow({title: 'Run on battery power', subtitle: 'It never runs in Power Saver mode or while a film is playing'});
        settings.bind('saver-on-battery', battery, 'active', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('saver-enabled', battery, 'sensitive', Gio.SettingsBindFlags.GET);
        when.add(battery);
        page.add(when);
        return page;
    }

    _gallery(settings) {
        const box = new Gtk.FlowBox({
            selection_mode: Gtk.SelectionMode.NONE, homogeneous: true,
            min_children_per_line: 2, max_children_per_line: 3, column_spacing: 6, row_spacing: 6,
        });
        let first = null;
        for (const [id, name, detail] of SCENES) {
            const picture = Gtk.Picture.new_for_file(this.dir.get_child('thumbs').get_child(`${id}.jpg`));
            picture.content_fit = Gtk.ContentFit.COVER;
            picture.set_size_request(190, 107);
            picture.overflow = Gtk.Overflow.HIDDEN;
            const words = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, margin_top: 6, margin_bottom: 2, margin_start: 4, margin_end: 4});
            words.append(new Gtk.Label({label: name, xalign: 0, css_classes: ['heading']}));
            words.append(new Gtk.Label({label: detail, xalign: 0, wrap: true, css_classes: ['caption', 'dim-label']}));
            const content = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
            content.append(picture);
            content.append(words);
            const button = new Gtk.ToggleButton({child: content, css_classes: ['flat', 'nilgiri-scene'], group: first});
            first ??= button;
            button.active = settings.get_string('saver-scene') === id;
            button.connect('toggled', () => {
                if (button.active)
                    settings.set_string('saver-scene', id);
            });
            settings.connect('changed::saver-scene', () => {
                if (settings.get_string('saver-scene') === id)
                    button.active = true;
            });
            box.append(button);
        }
        // The cards take the focus, not the cells around them.
        for (let cell = box.get_first_child(); cell; cell = cell.get_next_sibling())
            cell.focusable = false;
        return box;
    }

    _minutesRow(settings, key, title, choices) {
        const row = new Adw.ComboRow({title, model: Gtk.StringList.new(choices.map(minutes))});
        const show = () => {
            // A value set by hand is shown as the nearest choice, and kept.
            const now = settings.get_uint(key) / 60;
            const nearest = choices.reduce((best, n, i) => Math.abs(n - now) < Math.abs(choices[best] - now) ? i : best, 0);
            row._quiet = true;
            row.selected = nearest;
            row._quiet = false;
        };
        show();
        settings.connect(`changed::${key}`, show);
        row.connect('notify::selected', () => {
            if (!row._quiet)
                settings.set_uint(key, choices[row.selected] * 60);
        });
        return row;
    }

    _glassPage(settings) {
        const page = new Adw.PreferencesPage({title: 'Glass', icon_name: 'preferences-desktop-appearance-symbolic'});
        page.add(this._softwareNotice(settings));
        const group = new Adw.PreferencesGroup({
            title: 'Glass',
            description: 'For the dock, the top bar, menus and notifications. App windows stay solid.',
        });
        const enabled = new Adw.SwitchRow({title: 'Use glass'});
        settings.bind('glass-enabled', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(enabled);

        const scale = new Gtk.Scale({
            adjustment: new Gtk.Adjustment({lower: 0, upper: 1, step_increment: 0.05, page_increment: 0.2}),
            hexpand: true, valign: Gtk.Align.CENTER, width_request: 320, draw_value: false,
        });
        scale.add_mark(0, Gtk.PositionType.BOTTOM, 'Solid');
        scale.add_mark(0.6, Gtk.PositionType.BOTTOM, null);
        scale.add_mark(1, Gtk.PositionType.BOTTOM, 'Clear');
        scale.update_property?.([Gtk.AccessibleProperty.LABEL], ['How clear the glass is']);
        settings.bind('glass-clarity', scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        const clarity = new Adw.ActionRow({title: 'Clarity', subtitle: 'Text stays readable at every setting'});
        clarity.add_suffix(scale);
        settings.bind('glass-enabled', clarity, 'sensitive', Gio.SettingsBindFlags.GET);
        group.add(clarity);
        page.add(group);
        return page;
    }
}
