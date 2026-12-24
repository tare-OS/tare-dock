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

import { test, assertEqual, assertDeepEqual, assertTrue } from './lib/assert.js';
import { writeArtFile } from '../src/ui/modules/music/ArtCacheWrite.js';


function namesIn(dir) {
    const names = [];
    const children = Gio.File.new_for_path(dir).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = children.next_file(null); info; info = children.next_file(null)) names.push(info.get_name());
    return names.sort();
}

// Runs the body with an empty cover folder and removes it afterwards.
async function withCoverDir(body) {
    const dir = GLib.dir_make_tmp('tare-dock-art-XXXXXX');
    try {
        await body(dir, Gio.File.new_for_path(GLib.build_filenamev([dir, 'cover.jpg'])));
    } finally {
        for (const name of namesIn(dir)) Gio.File.new_for_path(GLib.build_filenamev([dir, name])).delete(null);
        Gio.File.new_for_path(dir).delete(null);
    }
}

function sizeOf(file) {
    try {
        return file.query_info('standard::size', Gio.FileQueryInfoFlags.NONE, null).get_size();
    } catch (_e) {
        return -1;
    }
}

test('writeArtFile: the cover is never seen half-written under its name', async () => {
    await withCoverDir(async (_dir, cover) => {
        const size = 32 * 1024 * 1024;
        const seen = new Set();
        const lookId = GLib.timeout_add(GLib.PRIORITY_HIGH, 1, () => {
            seen.add(sizeOf(cover));
            return GLib.SOURCE_CONTINUE;
        });
        try {
            await writeArtFile(cover, new GLib.Bytes(new Uint8Array(size)));
        } finally {
            GLib.source_remove(lookId);
        }

        const partial = [...seen].filter(looked => looked >= 0 && looked < size);
        assertDeepEqual(partial, [], 'sizes seen while writing that are not the whole cover');
        assertEqual(sizeOf(cover), size, 'size at the end');
    });
});

test('writeArtFile: the cover holds the bytes it was given and nothing else is left in the folder', async () => {
    await withCoverDir(async (dir, cover) => {
        await writeArtFile(cover, new GLib.Bytes(new TextEncoder().encode('picture')));

        const [, contents] = cover.load_contents(null);
        assertEqual(new TextDecoder().decode(contents), 'picture', 'contents');
        assertDeepEqual(namesIn(dir), ['cover.jpg'], 'files in the folder');
    });
});

test('writeArtFile: a cover that is already there is replaced', async () => {
    await withCoverDir(async (dir, cover) => {
        cover.replace_contents(new TextEncoder().encode('old picture'), null, false, Gio.FileCreateFlags.NONE, null);

        await writeArtFile(cover, new GLib.Bytes(new TextEncoder().encode('new')));

        const [, contents] = cover.load_contents(null);
        assertEqual(new TextDecoder().decode(contents), 'new', 'contents');
        assertDeepEqual(namesIn(dir), ['cover.jpg'], 'files in the folder');
    });
});

test('writeArtFile: a write that is cancelled fails and leaves nothing behind', async () => {
    await withCoverDir(async (dir, cover) => {
        const cancellable = new Gio.Cancellable();
        cancellable.cancel();

        let failed = false;
        try {
            await writeArtFile(cover, new GLib.Bytes(new TextEncoder().encode('picture')), cancellable);
        } catch (_e) {
            failed = true;
        }

        assertTrue(failed, 'the write failed');
        assertDeepEqual(namesIn(dir), [], 'files in the folder');
    });
});
