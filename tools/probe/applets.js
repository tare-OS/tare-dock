/*
* Dhruva GNOME Extension
* Copyright (C) 2026 NarkAgni
*
* This program is free software: you can redistribute it and/or modify
* it under the terms of the GNU General Public License as published by
* the Free Software Foundation, either version 3 of the License, or
* any later version.
*
* This program is distributed in the hope that it will be useful,
* but WITHOUT ANY WARRANTY; without even the implied warranty of
* MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
* GNU General Public License for more details.
*
* You should have received a copy of the GNU General Public License
* along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

/**
 * Stand-ins for the icons that other extensions and tray apps put in the top bar. Each is an
 * ordinary panel button with a text and a menu, and remembers how often its menu was opened and
 * which mouse buttons it was clicked with. It keeps the middle button for itself, as tray apps do.
 */

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import { isSeen } from './inspect.js';


// A text that starts with this names an icon to show instead, as most tray apps have.
const ICON_PREFIX = 'icon:';
// Some tray apps send a picture instead, which the icon then draws without having a name.
const PICTURE = 'picture';
const BUTTON_NAMES = { 1: 'left', 2: 'middle', 3: 'right' };

function pictureIcon() {
    const size = 16;
    const pixels = new Uint8Array(size * size * 4).fill(255);
    const content = St.ImageContent.new_with_preferred_size(size, size);
    content.set_bytes(global.stage.context.get_backend().get_cogl_context(), new GLib.Bytes(pixels),
        Cogl.PixelFormat.RGBA_8888, size, size, size * 4);
    const icon = new St.Icon({ icon_size: size });
    icon.content = content;
    return icon;
}

function makeLabel(text) {
    if (text === PICTURE) return pictureIcon();
    if (text.startsWith(ICON_PREFIX))
        return new St.Icon({ icon_name: text.slice(ICON_PREFIX.length), style_class: 'system-status-icon' });
    return new St.Label({ text, y_align: Clutter.ActorAlign.CENTER });
}

export class Applets {
    constructor() {
        this._items = new Map();
    }

    add(name, side, text) {
        if (this._items.has(name)) throw new Error(`there is an applet "${name}" already`);
        const button = new PanelMenu.Button(0.5, name);
        const label = makeLabel(text);
        button.add_child(label);
        button.menu.addAction(`${name} entry`, () => {});
        const item = { button, label, opened: 0, clicks: [] };
        button.connect('button-press-event', (_actor, event) => {
            item.clicks.push(BUTTON_NAMES[event.get_button()]);
            return event.get_button() === Clutter.BUTTON_MIDDLE ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        });
        button.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) item.opened++;
        });
        this._items.set(name, item);
        Main.panel.addToStatusArea(name, button, 0, side);
    }

    setText(name, text) {
        this._get(name).label.text = text;
    }

    remove(name) {
        this._get(name).button.destroy();
        this._items.delete(name);
    }

    read() {
        const applets = {};
        for (const [name, { button, label, opened, clicks }] of this._items) {
            const [x, y] = button.get_transformed_position();
            const [width, height] = button.get_transformed_size();
            // Of the text itself: what the label wants includes the margins the dock gives it.
            const text = label.clutter_text;
            const isTextCut = Boolean(text?.mapped) && text.width + 1 < text.get_preferred_width(-1)[1];
            applets[name] = {
                isShown: isSeen(button),
                isMenuOpen: button.menu.isOpen,
                opened,
                clicks,
                isTextCut,
                x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height),
                cx: Math.round(x + width / 2), cy: Math.round(y + height / 2),
            };
        }
        return applets;
    }

    destroy() {
        for (const { button } of this._items.values()) button.destroy();
        this._items.clear();
    }

    _get(name) {
        const item = this._items.get(name);
        if (!item) throw new Error(`there is no applet "${name}"`);
        return item;
    }
}
