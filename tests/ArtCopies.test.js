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
import GdkPixbuf from 'gi://GdkPixbuf';

import { test, assertEqual, assertDeepEqual, assertTrue } from './lib/assert.js';
import { ArtCopies, PILL_ART_PX, POPUP_ART_PX, artFilesToPrune } from '../src/ui/modules/music/ArtCopies.js';


const RED = 0xff0000ff;
const BLUE = 0x0000ffff;

function namesIn(dir) {
    const names = [];
    const children = Gio.File.new_for_path(dir).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = children.next_file(null); info; info = children.next_file(null)) names.push(info.get_name());
    return names.sort();
}

function saveCover(path, color, width = 640, height = 640) {
    const pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, width, height);
    pixbuf.fill(color);
    pixbuf.savev(path, 'png', [], []);
}

function look(path) {
    const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
    return { size: [pixbuf.get_width(), pixbuf.get_height()], color: [...pixbuf.get_pixels().slice(0, 3)] };
}

// Runs the body with a cover outside the folder of the copies, and removes both afterwards.
async function withCover(body) {
    const dir = GLib.dir_make_tmp('tare-dock-copies-XXXXXX');
    const coverDir = GLib.dir_make_tmp('tare-dock-cover-XXXXXX');
    const cancellable = new Gio.Cancellable();
    try {
        await body(new ArtCopies(dir, cancellable), GLib.build_filenamev([coverDir, 'cover.png']), dir, cancellable);
    } finally {
        for (const folder of [dir, coverDir]) {
            for (const name of namesIn(folder)) Gio.File.new_for_path(GLib.build_filenamev([folder, name])).delete(null);
            Gio.File.new_for_path(folder).delete(null);
        }
    }
}

test('ArtCopies: a cover gets one copy for the pill and one for the popup', async () => {
    await withCover(async (copies, cover, dir) => {
        saveCover(cover, RED);
        const { pill, popup } = await copies.get(cover);

        assertDeepEqual(look(pill), { size: [PILL_ART_PX, PILL_ART_PX], color: [255, 0, 0] });
        assertDeepEqual(look(popup), { size: [POPUP_ART_PX, POPUP_ART_PX], color: [255, 0, 0] });
        assertEqual(namesIn(dir).length, 2);
    });
});

test('ArtCopies: the shorter side of a wide cover fills the space it is shown in', async () => {
    await withCover(async (copies, cover) => {
        saveCover(cover, RED, 1280, 720);
        const { pill, popup } = await copies.get(cover);

        assertDeepEqual(look(pill).size, [Math.round(PILL_ART_PX * 16 / 9), PILL_ART_PX]);
        assertDeepEqual(look(popup).size, [Math.round(POPUP_ART_PX * 16 / 9), POPUP_ART_PX]);
    });
});

test('ArtCopies: a cover that is already small enough is used as it is', async () => {
    await withCover(async (copies, cover, dir) => {
        saveCover(cover, RED, PILL_ART_PX, PILL_ART_PX);

        assertDeepEqual(await copies.get(cover), { pill: cover, popup: cover });
        assertDeepEqual(namesIn(dir), []);
    });
});

test('ArtCopies: copies are made once, also for docks that ask at the same moment', async () => {
    await withCover(async (copies, cover) => {
        saveCover(cover, RED);
        const [first, second] = await Promise.all([copies.get(cover), copies.get(cover)]);
        const third = await copies.get(cover);

        assertDeepEqual(second, first);
        assertDeepEqual(third, first);
        assertEqual(copies.made, 1);
    });
});

test('ArtCopies: a player that puts a new cover in the same file gets new copies', async () => {
    await withCover(async (copies, cover) => {
        saveCover(cover, RED);
        const before = await copies.get(cover);
        saveCover(cover, BLUE);
        const after = await copies.get(cover);

        assertTrue(after.pill !== before.pill, 'the new cover has a copy of its own');
        assertDeepEqual(look(after.pill).color, [0, 0, 255]);
    });
});

test('ArtCopies: a file that is no picture is handed back, not an error', async () => {
    await withCover(async (copies, cover, dir) => {
        GLib.file_set_contents(cover, 'not a picture');

        assertDeepEqual(await copies.get(cover), { pill: cover, popup: cover });
        assertDeepEqual(namesIn(dir), []);
    });
});

test('artFilesToPrune: covers and copies are counted apart, and the newest of each are kept', () => {
    const files = [
        { name: 'a.jpg', time: 1 }, { name: 'b.jpg', time: 3 }, { name: 'c.jpg', time: 2 },
        { name: 'copy-a-pill.png', time: 1 }, { name: 'copy-a-popup.png', time: 1 },
        { name: 'copy-b-pill.png', time: 3 }, { name: 'copy-b-popup.png', time: 3 },
        { name: 'copy-c-pill.png', time: 2 }, { name: 'copy-c-popup.png', time: 2 },
        { name: 'notes.txt', time: 0 },
    ];
    assertDeepEqual(artFilesToPrune(files, 2).sort(), ['a.jpg', 'copy-a-pill.png', 'copy-a-popup.png']);
});
