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


// What the icons on the dock were made from. GNOME says that the installed apps changed without
// saying which, and most of the time it is none of the apps on the dock.

function lookOf(app) {
    const icon = app.get_icon();
    return `${app.get_name()}\n${icon ? icon.to_string() : ''}`;
}

/** Remembers the apps among the items of the dock, and the name and icon each has now. */
export function rememberApps(items) {
    const shown = new Map();
    for (const { key, type, entity } of items) {
        if (type === 'app') shown.set(key, { app: entity, look: lookOf(entity) });
    }
    return shown;
}

/**
 * Whether the apps among `items` are others than the remembered ones, or look different. An app
 * that GNOME has put a new object in place of counts too: its icon would start the old one.
 */
export function haveAppsChanged(shown, items) {
    const current = rememberApps(items);
    if (current.size !== shown.size) return true;
    for (const [key, { app, look }] of current) {
        const before = shown.get(key);
        if (!before || before.app !== app || before.look !== look) return true;
    }
    return false;
}
