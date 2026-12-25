// Nilgiri: glass surfaces and animated screensavers for GNOME Shell.

import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Glass} from './glass.js';
import {Saver} from './saver.js';

export default class NilgiriExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._style = St.Settings.get();

        // Without a graphics card every frame is drawn by the processor. The
        // effects would then slow the desktop down, so they wait for a yes.
        const software = !global.backend.is_rendering_hardware_accelerated();
        if (this._settings.get_boolean('software-rendering') !== software)
            this._settings.set_boolean('software-rendering', software);

        this._saver = new Saver(this, this._settings);
        this._saver.enable();

        this._settings.connectObject(
            'changed::glass-enabled', () => this._syncGlass(),
            'changed::allow-software-rendering', () => this._syncGlass(), this);
        this._style.connectObject('notify::high-contrast', () => this._syncGlass(), this);
        this._syncGlass();
    }

    disable() {
        this._settings.disconnectObject(this);
        this._style.disconnectObject(this);
        this._glass?.disable();
        this._glass = null;
        this._saver.disable();
        this._saver = null;
        this._settings = null;
        this._style = null;
    }

    _syncGlass() {
        const capable = !this._settings.get_boolean('software-rendering') ||
            this._settings.get_boolean('allow-software-rendering');
        const wanted = capable && !this._style.high_contrast &&
            this._settings.get_boolean('glass-enabled');

        if (wanted && !this._glass) {
            this._glass = new Glass(this, this._settings);
            this._glass.enable();
        } else if (!wanted && this._glass) {
            this._glass.disable();
            this._glass = null;
        }
    }
}
