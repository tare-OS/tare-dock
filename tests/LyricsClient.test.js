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

import { test, assertEqual, assertDeepEqual } from './lib/assert.js';
import { LyricsClient } from '../src/ui/modules/music/LyricsClient.js';


// Answers from memory, so the tests stay off the network.
class OfflineClient extends LyricsClient {
    async _fetchJson() {
        return { syncedLyrics: '[00:01.00] one\n[00:03.00] two' };
    }
}

function removeFolder(path) {
    const folder = Gio.File.new_for_path(path);
    const children = folder.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = children.next_file(null); info; info = children.next_file(null))
        folder.get_child(info.get_name()).delete(null);
    folder.delete(null);
}

// Runs the body with a client that has the lyrics of one song and keeps its cache file in a folder of its own.
async function withClient(body) {
    const dir = GLib.dir_make_tmp('tare-dock-lyrics-XXXXXX');
    const client = new OfflineClient(GLib.build_filenamev([dir, 'lyrics_cache.json']));
    try {
        await client.getLyrics('Song', 'Singer', 0);
        await body(client);
    } finally {
        client.destroy();
        await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        removeFolder(dir);
    }
}

test('LyricsClient: a changed offset is told to everyone who listens', async () => {
    await withClient(async client => {
        const first = [];
        const second = [];
        client.onOffsetChanged((...args) => first.push(args));
        client.onOffsetChanged((...args) => second.push(args));

        client.setOffset('Song', 'Singer', 500);

        assertDeepEqual(first, [['Song', 'Singer', 500]], 'first listener');
        assertDeepEqual(second, [['Song', 'Singer', 500]], 'second listener');
        assertEqual((await client.getLyrics('Song', 'Singer', 0)).offset, 500, 'offset kept with the lyrics');
    });
});

test('LyricsClient: a listener that left is told nothing more', async () => {
    await withClient(async client => {
        const stayed = [];
        const left = [];
        client.onOffsetChanged((...args) => stayed.push(args));
        const leave = client.onOffsetChanged((...args) => left.push(args));

        leave();
        client.setOffset('Song', 'Singer', 500);

        assertEqual(stayed.length, 1, 'the listener that stayed');
        assertEqual(left.length, 0, 'the listener that left');
    });
});

test('LyricsClient: an offset for a song without lyrics is told to no one', async () => {
    await withClient(async client => {
        const heard = [];
        client.onOffsetChanged((...args) => heard.push(args));

        client.setOffset('Another Song', 'Singer', 500);

        assertEqual(heard.length, 0, 'calls');
    });
});

test('LyricsClient: the same offset again is told to no one', async () => {
    await withClient(async client => {
        client.setOffset('Song', 'Singer', 500);
        const heard = [];
        client.onOffsetChanged((...args) => heard.push(args));

        client.setOffset('Song', 'Singer', 500);

        assertEqual(heard.length, 0, 'calls');
    });
});

// A server that knows two songs of one artist and, like the real one, finds both in a search for the artist.
class TwoSongsClient extends LyricsClient {
    async _fetchJson(url) {
        const songs = ['Another Song', 'Wanted Song'].map(trackName => ({ trackName, duration: 200, syncedLyrics: `[00:01.00] ${trackName}` }));
        if (url.includes('/search?')) return songs;
        const wanted = decodeURIComponent(/track_name=([^&]*)/.exec(url)[1]);
        return songs.find(song => song.trackName === wanted) || null;
    }
}

async function firstLineFor(title, artist) {
    const client = new TwoSongsClient('/nonexistent/lyrics_cache.json');
    try {
        const entry = await client.getLyrics(title, artist, 200);
        return entry && entry.lines[0].text;
    } finally {
        client.destroy();
    }
}

test('LyricsClient: a video titled "Artist - Song" gets the lyrics of that song', async () => {
    assertEqual(await firstLineFor('Singer - Wanted Song (Official Video)', 'Singer'), 'Wanted Song');
});

test('LyricsClient: a song the server does not know gets no lyrics, not those of another song', async () => {
    assertEqual(await firstLineFor('Singer - Unknown Tune (Official Video)', 'Singer'), null);
});
