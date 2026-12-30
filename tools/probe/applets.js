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
 * ordinary panel button with a text and a menu, and remembers how often its menu was opened.
 */

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import { isSeen } from './inspect.js';


// A text that starts with this names an icon to show instead, as most tray apps have.
const ICON_PREFIX = 'icon:';

export class Applets {
    constructor() {
        this._items = new Map();
    }

    add(name, side, text) {
        if (this._items.has(name)) throw new Error(`there is an applet "${name}" already`);
        const button = new PanelMenu.Button(0.5, name);
        const label = text.startsWith(ICON_PREFIX)
            ? new St.Icon({ icon_name: text.slice(ICON_PREFIX.length), style_class: 'system-status-icon' })
            : new St.Label({ text, y_align: Clutter.ActorAlign.CENTER });
        button.add_child(label);
        button.menu.addAction(`${name} entry`, () => {});
        const item = { button, label, opened: 0 };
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
        for (const [name, { button, label, opened }] of this._items) {
            const [x, y] = button.get_transformed_position();
            const [width, height] = button.get_transformed_size();
            const [, wantedWidth] = label.get_preferred_width(-1);
            applets[name] = {
                isShown: isSeen(button),
                isMenuOpen: button.menu.isOpen,
                opened,
                isTextCut: button.mapped && label.width + 1 < wantedWidth,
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
