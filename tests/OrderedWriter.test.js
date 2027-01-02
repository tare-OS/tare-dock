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
import { OrderedWriter } from '../src/core/OrderedWriter.js';


function wait(ms) {
    return new Promise(resolve => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
}

function read(path) {
    const [, contents] = Gio.File.new_for_path(path).load_contents(null);
    return new TextDecoder().decode(contents);
}

// Runs the body with the path of a file that does not exist yet, in a folder that does not either.
async function withPath(body) {
    const root = GLib.dir_make_tmp('tare-dock-write-XXXXXX');
    const dir = GLib.build_filenamev([root, 'new']);
    const path = GLib.build_filenamev([dir, 'saved.json']);
    try {
        await body(path);
    } finally {
        for (const made of [path, dir, root]) Gio.File.new_for_path(made).delete(null);
    }
}

test('OrderedWriter: what was written last is in the file, however long the one before takes', async () => {
    await withPath(async path => {
        const writer = new OrderedWriter();
        writer.write(path, 'x'.repeat(64 * 1024 * 1024));
        writer.write(path, 'second');
        writer.write(path, 'third');
        for (let i = 0; i < 100 && writer.isBusy; i++) await wait(50);

        assertEqual(writer.isBusy, false, 'still writing');
        assertEqual(read(path), 'third', 'contents');
    });
});

test('OrderedWriter: two files do not wait for each other', async () => {
    await withPath(async path => {
        const other = `${path}.other`;
        const writer = new OrderedWriter();
        writer.write(path, 'one');
        writer.write(other, 'two');
        for (let i = 0; i < 100 && writer.isBusy; i++) await wait(10);

        const contents = [read(path), read(other)];
        Gio.File.new_for_path(other).delete(null);
        assertDeepEqual(contents, ['one', 'two'], 'contents');
    });
});
