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


import { getTrayPreferenceKey, savedOrder } from '../src/core/panel/TrayIndicatorId.js';
import { test, assertEqual, assertDeepEqual } from './lib/assert.js';


test('getTrayPreferenceKey: a notifier retains its key when its bus name or PID changes', () => {
    const indicator = { _indicator: { id: 'org.example.Mail' } };
    const savedKey = getTrayPreferenceKey('appindicator-org.kde.StatusNotifierItem-123-1', indicator);
    assertEqual(savedKey, 'appindicator-id:org.example.Mail');
    assertEqual(getTrayPreferenceKey('appindicator-:1.51@/StatusNotifierItem', indicator), savedKey);
});

test('getTrayPreferenceKey: generated tray-icon IDs use the notifier title', () => {
    const first = { _indicator: { id: 'tray-icon tray app 123-1', title: 'Example Chat' } };
    const second = { _indicator: { id: 'tray-icon tray app 456-1', title: 'Example Chat' } };
    const savedKey = getTrayPreferenceKey('appindicator-:1.18@/Item', first);
    assertEqual(savedKey, 'appindicator-title:Example Chat');
    assertEqual(getTrayPreferenceKey('appindicator-:1.51@/Item', second), savedKey);
});

test('getTrayPreferenceKey: different Electron apps sharing an Id get distinct keys', () => {
    const id = 'chrome_status_icon_1';
    const first = { _indicator: { id, _appInfo: { get_executable: () => '/opt/example/Example' } } };
    const reconnected = { _indicator: { id, _fakeAppInfo: { get_executable: () => 'example' } } };
    const second = { _indicator: { id, _appInfo: { get_executable: () => 'other' } } };
    const savedKey = getTrayPreferenceKey('appindicator-:1.18@/Item', first);
    assertEqual(savedKey, 'appindicator-id:example:chrome_status_icon_1');
    assertEqual(getTrayPreferenceKey('appindicator-:1.51@/Item', reconnected), savedKey);
    assertEqual(getTrayPreferenceKey('appindicator-:1.52@/Item', second), 'appindicator-id:other:chrome_status_icon_1');
});

test('getTrayPreferenceKey: falls back to the panel role when identity is unavailable', () => {
    const role = 'appindicator-:1.18@/Item';
    assertEqual(getTrayPreferenceKey('example-applet', {}), 'example-applet');
    assertEqual(getTrayPreferenceKey(role, {}), role);
    assertEqual(getTrayPreferenceKey(role, { _indicator: { id: 'chrome_status_icon_1' } }), role);
});

test('getTrayPreferenceKey: an icon keeps its key while its app is quitting', () => {
    const role = 'appindicator-:1.18@/Item';
    const indicator = { _indicator: { id: 'org.example.Mail' } };
    getTrayPreferenceKey(role, indicator);
    indicator._indicator.id = null;
    assertEqual(getTrayPreferenceKey(role, indicator), 'appindicator-id:org.example.Mail');
});

test('savedOrder: an icon that is away keeps its place, unless its key was made for one session', () => {
    assertDeepEqual(savedOrder(['example-applet', 'appindicator-id:org.example.Mail', 'appindicator-title:Example Chat'], []),
        ['example-applet', 'appindicator-id:org.example.Mail', 'appindicator-title:Example Chat']);
    assertDeepEqual(savedOrder(['appindicator-:1.18@/Item', 'example-applet', 'appindicator-org.kde.StatusNotifierItem-123-1'], []),
        ['example-applet'], 'a D-Bus address and a process number');
});

test('savedOrder: an icon that was saved under its panel role goes by its key', () => {
    const item = { name: 'appindicator-:1.51@/Item', preferenceKey: 'appindicator-id:org.example.Mail' };
    assertDeepEqual(savedOrder(['a', 'appindicator-:1.51@/Item', 'b'], [item]), ['a', 'appindicator-id:org.example.Mail', 'b']);
    assertDeepEqual(savedOrder(['appindicator-id:org.example.Mail', 'appindicator-:1.51@/Item'], [item]),
        ['appindicator-id:org.example.Mail'], 'not twice');
});

test('savedOrder: an icon without a lasting key keeps its place while it is there', () => {
    const item = { name: 'appindicator-:1.51@/Item', preferenceKey: 'appindicator-:1.51@/Item' };
    assertDeepEqual(savedOrder(['a', 'appindicator-:1.51@/Item'], [item]), ['a', 'appindicator-:1.51@/Item']);
});
