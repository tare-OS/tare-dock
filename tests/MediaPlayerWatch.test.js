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


import GLib from 'gi://GLib';

import { test, assertEqual } from './lib/assert.js';
import { isMediaPlayer, watchForMediaPlayer } from '../src/core/MediaPlayerWatch.js';


const PLAYER = 'org.mpris.MediaPlayer2.spotify';
const PROXY_PLAYER = 'org.mpris.MediaPlayer2.playerctld';

/** A session bus that the test drives: it answers ListNames and tells of new and lost names. */
function fakeBus() {
    const bus = {
        subscriptions: new Map(),
        lastId: 0,
        answerNames: null,
        signal_subscribe(_sender, _iface, _member, _path, _arg0, _flags, callback) {
            this.subscriptions.set(++this.lastId, callback);
            return this.lastId;
        },
        signal_unsubscribe(id) {
            this.subscriptions.delete(id);
        },
        call(...args) {
            const callback = args.pop();
            this.answerNames = names => callback(this, names);
        },
        call_finish(names) {
            if (!names) throw new Error('The bus did not answer');
            return new GLib.Variant('(as)', [names]);
        },
        changeOwner(name, oldOwner, newOwner) {
            for (const callback of [...this.subscriptions.values()])
                callback(this, '', '', '', '', new GLib.Variant('(sss)', [name, oldOwner, newOwner]));
        },
    };
    return bus;
}

function watched() {
    const bus = fakeBus();
    const log = { found: 0 };
    const stop = watchForMediaPlayer(bus, () => log.found++);
    return { bus, log, stop };
}

test('MediaPlayerWatch: only the bus names of real players count', () => {
    assertEqual(isMediaPlayer(PLAYER), true);
    assertEqual(isMediaPlayer(PROXY_PLAYER), false, 'playerctld only forwards other players:');
    assertEqual(isMediaPlayer('org.mpris.MediaPlayer2'), false);
    assertEqual(isMediaPlayer('org.gnome.Shell'), false);
});

test('MediaPlayerWatch: a player that already runs is found', () => {
    const { bus, log } = watched();
    bus.answerNames(['org.gnome.Shell', PLAYER]);
    assertEqual(log.found, 1);
});

test('MediaPlayerWatch: a player that starts later is found', () => {
    const { bus, log } = watched();
    bus.answerNames(['org.gnome.Shell', PROXY_PLAYER]);
    assertEqual(log.found, 0, 'with no player:');
    bus.changeOwner(PLAYER, '', ':1.42');
    assertEqual(log.found, 1, 'after one started:');
});

test('MediaPlayerWatch: a player that quits is not a find', () => {
    const { bus, log } = watched();
    bus.changeOwner(PLAYER, ':1.42', '');
    assertEqual(log.found, 0);
});

test('MediaPlayerWatch: the first find is the only one, and ends the subscription', () => {
    const { bus, log } = watched();
    bus.changeOwner(PLAYER, '', ':1.42');
    bus.answerNames([PLAYER]);
    assertEqual(log.found, 1);
    assertEqual(bus.subscriptions.size, 0);
});

test('MediaPlayerWatch: nothing is found after stop', () => {
    const { bus, log, stop } = watched();
    stop();
    assertEqual(bus.subscriptions.size, 0);
    bus.answerNames([PLAYER]);
    assertEqual(log.found, 0);
});

test('MediaPlayerWatch: a bus that does not list its names still tells of a new player', () => {
    const { bus, log } = watched();
    bus.answerNames(null);
    bus.changeOwner(PLAYER, '', ':1.42');
    assertEqual(log.found, 1);
});
