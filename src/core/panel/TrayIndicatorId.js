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


// An app that quits loses its Id a moment before its icon goes; the icon keeps its last key until then.
const lastKeys = new WeakMap();

export function getTrayPreferenceKey(name, indicator) {
    if (!name.startsWith('appindicator-')) return name;
    if (!indicator?._indicator?.id) return lastKeys.get(indicator) ?? name;

    const key = stableKey(name, indicator);
    lastKeys.set(indicator, key);
    return key;
}

/** Whether a key still names the same icon after its app was closed. A panel role with a D-Bus address or a PID does not. */
function isLastingKey(key) {
    return !key.startsWith('appindicator-') || key.startsWith('appindicator-id:') || key.startsWith('appindicator-title:');
}

/**
 * A saved order of icons, with the ones that are there now under the key they are saved by, and
 * without the keys that can never come back.
 */
export function savedOrder(keys, items) {
    const keyByName = new Map(items.map(({ name, preferenceKey }) => [name, preferenceKey]));
    const present = new Set(keyByName.values());
    const order = keys.map(key => keyByName.get(key) ?? key);
    return [...new Set(order)].filter(key => present.has(key) || isLastingKey(key));
}

function stableKey(name, indicator) {
    // The AppIndicator panel role can contain a D-Bus address or a PID.
    // Prefer the app's StatusNotifierItem Id, which survives reconnection.
    const notifier = indicator._indicator;
    const id = notifier.id;

    if (/^tray-icon tray app \d+-\d+$/.test(id)) {
        return notifier.title ? `appindicator-title:${notifier.title}` : name;
    }

    if (/^chrome_status_icon_\d+$/.test(id)) {
        // Separate Electron apps can publish the same Chromium-generated Id.
        const app = notifier._appInfo ?? notifier._fakeAppInfo;
        const executable = app?.get_executable()?.split('/').at(-1)?.toLowerCase();
        if (!executable || executable === 'true') return name;
        return `appindicator-id:${executable}:${id}`;
    }

    return `appindicator-id:${id}`;
}
