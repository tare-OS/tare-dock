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


import { test, assertEqual } from './lib/assert.js';
import { rememberApps, haveAppsChanged } from '../src/ui/dock/ShownApps.js';


function fakeApp(id, { name = id, icon = `${id}-icon` } = {}) {
    const app = {
        name,
        icon,
        get_id: () => id,
        get_name: () => app.name,
        get_icon: () => (app.icon === null ? null : { to_string: () => app.icon }),
    };
    return app;
}

const item = app => ({ key: app.get_id(), type: 'app', entity: app });
const SEPARATOR = { key: 'dhruva-sep-end', type: 'separator', entity: null };

test('ShownApps: the same apps with the same icons have not changed', () => {
    const items = [item(fakeApp('files')), SEPARATOR, item(fakeApp('web'))];
    assertEqual(haveAppsChanged(rememberApps(items), items), false);
});

test('ShownApps: an app that got another icon has changed', () => {
    const app = fakeApp('files');
    const shown = rememberApps([item(app)]);
    app.icon = 'new-icon';
    assertEqual(haveAppsChanged(shown, [item(app)]), true);
});

test('ShownApps: an app that got another name has changed', () => {
    const app = fakeApp('files');
    const shown = rememberApps([item(app)]);
    app.name = 'New name';
    assertEqual(haveAppsChanged(shown, [item(app)]), true);
});

test('ShownApps: an app that GNOME replaced with a new object has changed, because the icon on the dock starts the old one', () => {
    const shown = rememberApps([item(fakeApp('files'))]);
    assertEqual(haveAppsChanged(shown, [item(fakeApp('files'))]), true);
});

test('ShownApps: an app that came or went is a change', () => {
    const files = item(fakeApp('files'));
    const web = item(fakeApp('web'));
    assertEqual(haveAppsChanged(rememberApps([files]), [files, web]), true, 'one came:');
    assertEqual(haveAppsChanged(rememberApps([files, web]), [files]), true, 'one went:');
});

test('ShownApps: an app without an icon can be compared', () => {
    const items = [item(fakeApp('files', { icon: null }))];
    assertEqual(haveAppsChanged(rememberApps(items), items), false);
});
