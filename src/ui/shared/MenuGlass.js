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


import { Settings } from '../../core/SettingsManager.js';


// With blur on, a menu is glass: the blurred screen behind it shows through, and over a bright
// window white text has nothing dark to stand on. This is the dark layer every menu and popup
// draws over its glass. The "Menu Background" setting is its strength: 0 is the bare glass,
// 1 hides what is behind.
export function menuGlassFill() {
    const strength = Math.min(1, Math.max(0, Settings.blurMenuBackground || 0));
    return `rgba(24, 24, 31, ${Math.round(strength * 100) / 100})`;
}
