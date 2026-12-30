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


import Gio from 'gi://Gio';
import GLib from 'gi://GLib';


export const MPRIS_NAMESPACE = 'org.mpris.MediaPlayer2';
export const MPRIS_PREFIX = `${MPRIS_NAMESPACE}.`;
const IGNORED_PLAYERS = [`${MPRIS_PREFIX}playerctld`];

export function isMediaPlayer(busName) {
    return busName.startsWith(MPRIS_PREFIX) && !IGNORED_PLAYERS.includes(busName);
}

/**
 * Calls `onFound` once, as soon as a media player is on the bus: one that runs already or the
 * next one to start. Returns a function that stops looking.
 */
export function watchForMediaPlayer(bus, onFound) {
    const cancellable = new Gio.Cancellable();
    let subscriptionId = 0;

    const stop = () => {
        if (!subscriptionId) return;
        bus.signal_unsubscribe(subscriptionId);
        subscriptionId = 0;
        cancellable.cancel();
    };
    const check = busName => {
        if (!subscriptionId || !isMediaPlayer(busName)) return;
        stop();
        onFound();
    };

    subscriptionId = bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
        '/org/freedesktop/DBus', MPRIS_NAMESPACE, Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE,
        (_connection, _sender, _path, _iface, _signal, params) => {
            const [name, , newOwner] = params.deepUnpack();
            if (newOwner) check(name);
        });

    bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames', null,
        new GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, -1, cancellable, (connection, res) => {
            let names;
            try {
                [names] = connection.call_finish(res).deepUnpack();
            } catch (_e) {
                return;
            }
            names.forEach(check);
        });

    return stop;
}
