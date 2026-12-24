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
 * A stand-in for apps that notify, for the measuring scenarios. It sends the
 * three kinds of updates that reach the dock's badges, one every STEP_MS:
 *
 *   1. unread counts that an app on the dock publishes (Unity launcher API),
 *      first counts that change the badge, then counts that all read "99+"
 *   2. unread counts of an app that is not on the dock
 *   3. ordinary notifications, sent and then closed
 *
 *   gjs -m notifier.js <counting-app-id> <notifying-app-id>
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';


const STEP_MS = 300;
const HIDDEN_APP = 'org.example.NotOnTheDock.desktop';

const [countingApp, notifyingApp] = ARGV;
if (!countingApp || !notifyingApp) {
    printerr('usage: gjs -m notifier.js <counting-app-id> <notifying-app-id>');
    imports.system.exit(1);
}

const loop = new GLib.MainLoop(null, false);
const bus = Gio.DBus.session;
const notificationIds = [];

function sendCount(appId, count) {
    const properties = { 'count': new GLib.Variant('x', count), 'count-visible': new GLib.Variant('b', count > 0) };
    bus.emit_signal(null, '/tareperf', 'com.canonical.Unity.LauncherEntry', 'Update',
        new GLib.Variant('(sa{sv})', [`application://${appId}`, properties]));
}

function callNotifications(method, parameters) {
    return bus.call_sync('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications',
        method, parameters, null, Gio.DBusCallFlags.NONE, 5000, null);
}

function notify(number) {
    const hints = { 'desktop-entry': new GLib.Variant('s', notifyingApp.replace(/\.desktop$/, '')) };
    const reply = callNotifications('Notify',
        new GLib.Variant('(susssasa{sv}i)', ['perf', 0, '', `Message ${number}`, 'A test notification', [], hints, -1]));
    notificationIds.push(reply.deepUnpack()[0]);
}

const steps = [];
for (let count = 1; count <= 5; count++) steps.push(() => sendCount(countingApp, count));
for (let count = 100; count <= 105; count++) steps.push(() => sendCount(countingApp, count));
steps.push(() => sendCount(countingApp, 7));
for (let count = 1; count <= 5; count++) steps.push(() => sendCount(HIDDEN_APP, count));
for (let number = 1; number <= 5; number++) steps.push(() => notify(number));
for (let number = 1; number <= 4; number++) {
    steps.push(() => callNotifications('CloseNotification', new GLib.Variant('(u)', [notificationIds.shift()])));
}

GLib.timeout_add(GLib.PRIORITY_DEFAULT, STEP_MS, () => {
    const step = steps.shift();
    if (step) {
        step();
        return GLib.SOURCE_CONTINUE;
    }
    // The counts disappear with the sender, so stay until the scenario has looked at them.
    return GLib.SOURCE_REMOVE;
});
loop.run();
