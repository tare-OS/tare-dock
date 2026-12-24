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
import { CoverDownloader } from '../src/ui/modules/music/CoverDownloader.js';
import { artCacheFileName } from '../src/ui/modules/music/ArtCacheName.js';

const COVER = 'https://covers.example/album/1.jpg';
const OTHER = 'https://covers.example/album/2.jpg';
const MISSING = 'https://covers.example/album/missing.jpg';

// Answers from memory a moment later, so the tests stay off the network; counts what it was asked for.
class OfflineDownloader extends CoverDownloader {
    constructor(cacheDir) {
        super(cacheDir);
        this.fetched = [];
    }

    async _fetchBytes(url) {
        this.fetched.push(url);
        await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        if (url === MISSING) return null;
        return new GLib.Bytes(new TextEncoder().encode(`picture of ${url}`));
    }
}

function namesIn(dir) {
    const names = [];
    const children = Gio.File.new_for_path(dir).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = children.next_file(null); info; info = children.next_file(null)) names.push(info.get_name());
    return names.sort();
}

function textOf(path) {
    const [, contents] = Gio.File.new_for_path(path).load_contents(null);
    return new TextDecoder().decode(contents);
}

// Runs the body with a downloader that keeps its covers in a folder of its own, and removes the folder afterwards.
async function withDownloader(body) {
    const dir = GLib.dir_make_tmp('tare-dock-covers-XXXXXX');
    const downloader = new OfflineDownloader(dir);
    try {
        await body(downloader, dir);
    } finally {
        downloader.destroy();
        for (const name of namesIn(dir)) Gio.File.new_for_path(GLib.build_filenamev([dir, name])).delete(null);
        Gio.File.new_for_path(dir).delete(null);
    }
}

test('CoverDownloader: two docks that ask for a cover at the same moment share one download', async () => {
    await withDownloader(async (downloader, dir) => {
        const [first, second] = await Promise.all([downloader.getCover(COVER), downloader.getCover(COVER)]);

        assertEqual(first, GLib.build_filenamev([dir, artCacheFileName(COVER)]), 'path of the cover');
        assertEqual(second, first, 'the second dock gets the same file');
        assertDeepEqual(downloader.fetched, [COVER], 'downloads');
        assertEqual(textOf(first), `picture of ${COVER}`, 'contents');
    });
});

test('CoverDownloader: a cover that is on disk is not downloaded again', async () => {
    await withDownloader(async downloader => {
        const first = await downloader.getCover(COVER);
        const again = await downloader.getCover(COVER);

        assertEqual(again, first, 'path of the cover');
        assertDeepEqual(downloader.fetched, [COVER], 'downloads');
    });
});

test('CoverDownloader: different covers are each downloaded', async () => {
    await withDownloader(async (downloader, dir) => {
        const [first, second] = await Promise.all([downloader.getCover(COVER), downloader.getCover(OTHER)]);

        assertTrue(first !== second, 'two files');
        assertDeepEqual(downloader.fetched.slice().sort(), [COVER, OTHER], 'downloads');
        assertEqual(namesIn(dir).length, 2, 'files in the folder');
    });
});

test('CoverDownloader: a cover that cannot be had is asked for once by all docks, and not again at once', async () => {
    await withDownloader(async (downloader, dir) => {
        const [first, second] = await Promise.all([downloader.getCover(MISSING), downloader.getCover(MISSING)]);
        const again = await downloader.getCover(MISSING);

        assertEqual(first, null, 'first dock');
        assertEqual(second, null, 'second dock');
        assertEqual(again, null, 'a moment later');
        assertDeepEqual(downloader.fetched, [MISSING], 'downloads');
        assertDeepEqual(namesIn(dir), [], 'files in the folder');
    });
});

test('CoverDownloader: nothing is downloaded once it has been shut down', async () => {
    await withDownloader(async downloader => {
        downloader.destroy();

        assertEqual(await downloader.getCover(COVER), null, 'result');
        assertDeepEqual(downloader.fetched, [], 'downloads');
    });
});
