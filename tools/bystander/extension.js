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
 * Another extension with an icon in the top bar, for scenarios to switch off and on. It is
 * switched on before the dock: when it goes, GNOME also switches off and on every extension that
 * came after it, the dock included. It is never packed or installed.
 */

import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';


export default class Bystander extends Extension {
    enable() {
        this._button = new PanelMenu.Button(0.5, 'Bystander');
        this._button.add_child(new St.Icon({ icon_name: 'face-smile-symbolic', style_class: 'system-status-icon' }));
        Main.panel.addToStatusArea('tare-dock-bystander', this._button);
    }

    disable() {
        this._button?.destroy();
        this._button = null;
    }
}
