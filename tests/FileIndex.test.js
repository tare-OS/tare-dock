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

import {
    FileIndex, WALK_ATTRIBUTES, walksOn, fillNameDetails, describeAttributes, typeAndIcon,
    acquireFileIndex, releaseFileIndex,
} from '../src/ui/startmenu/FileIndex.js';
import { test, assertEqual, assertDeepEqual, assertTrue, assertFalse } from './lib/assert.js';
import { readShippedDefaults } from './lib/fakes.js';


// The start menu finds files by name. For that it keeps a list of what is in the home folder.
// Making that list must stay cheap: it is made when asked for and not before, it opens no file,
// it stays on the drive the home folder is on, and all docks share the one list.

function write(root, relative, text = 'plain words in a file\n') {
    const path = GLib.build_filenamev([root, relative]);
    GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);
    GLib.file_set_contents(path, text);
    return path;
}

function removeTree(path) {
    const dir = Gio.File.new_for_path(path);
    const children = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    let info;
    while ((info = children.next_file(null))) {
        const child = dir.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY) removeTree(child.get_path());
        else child.delete(null);
    }
    dir.delete(null);
}

// A small home folder: files with and without an ending in their name, a hidden folder, a
// folder of build output, a link to a folder, and "nas", which the tests treat as another drive.
async function withHome(body) {
    const root = GLib.Dir.make_tmp('tare-dock-index-XXXXXX');
    write(root, 'report.pdf');
    write(root, 'notes');
    write(root, '.hidden/secret.txt');
    write(root, 'node_modules/package.js');
    write(root, 'projects/alpha/plan.md');
    write(root, 'nas/far.txt');
    Gio.File.new_for_path(GLib.build_filenamev([root, 'shortcut'])).make_symbolic_link('projects', null);
    try {
        await body(root);
    } finally {
        removeTree(root);
    }
}

function indexOf(root, options = {}) {
    return new FileIndex({
        root,
        filesystemOf: info => info.get_name() === 'nas' ? 'another-drive' : 'home-drive',
        ...options,
    });
}

function names(index) {
    return index.files.map(entry => entry.name).sort();
}

test('FileIndex: nothing is listed until the list is asked for', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        assertDeepEqual(names(index), []);
        index.destroy();
    });
});

test('FileIndex: lists files and folders by name, without hidden folders and build output', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure({ otherDrives: true });
        assertDeepEqual(names(index), ['alpha', 'far.txt', 'nas', 'notes', 'plan.md', 'projects', 'report.pdf', 'shortcut']);
        index.destroy();
    });
});

test('FileIndex: an entry says where the file is, how deep, and when it was last used', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure();
        const plan = index.files.find(entry => entry.name === 'plan.md');
        const folder = index.files.find(entry => entry.name === 'projects');
        const path = GLib.build_filenamev([root, 'projects', 'alpha', 'plan.md']);

        assertEqual(plan.uri, GLib.filename_to_uri(path, null), 'uri');
        assertEqual(plan.location, GLib.build_filenamev([root, 'projects', 'alpha']), 'location');
        assertEqual(plan.preparedName, 'plan.md', 'prepared name');
        assertEqual(plan.dirCount, 2, 'folders below home');
        assertFalse(plan.isDirectory, 'a file');
        assertTrue(plan.lastUse > 0 && plan.time > 0, 'times');
        assertTrue(folder.isDirectory, 'a folder');
        assertEqual(folder.dirCount, 0, 'a folder in home itself');
        index.destroy();
    });
});

test('FileIndex: a link to a folder is listed but not followed', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure();
        assertEqual(names(index).filter(name => name === 'shortcut').length, 1, 'the link itself');
        assertEqual(names(index).filter(name => name === 'plan.md').length, 1, 'what it points to is listed once');
        index.destroy();
    });
});

test('FileIndex: the walk asks only for what a folder listing gives, so no file is opened', () => {
    for (const costly of ['content-type', 'standard::icon', 'thumbnail', 'preview'])
        assertFalse(WALK_ATTRIBUTES.includes(costly), `walk must not ask for ${costly}`);
});

test('FileIndex: an entry from the walk has no type, icon or thumbnail yet', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure();
        const notes = index.files.find(entry => entry.name === 'notes');
        assertEqual(notes.contentType, undefined, 'type');
        assertEqual(notes.gicon, undefined, 'icon');
        assertEqual(notes.thumbnail, undefined, 'thumbnail');
        index.destroy();
    });
});

test('FileIndex: a folder on another drive is listed but not entered', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure();
        assertDeepEqual(names(index), ['alpha', 'nas', 'notes', 'plan.md', 'projects', 'report.pdf', 'shortcut']);
        index.destroy();
    });
});

test('FileIndex: switching other drives on or off makes a new list', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure({ otherDrives: false });
        assertFalse(names(index).includes('far.txt'), 'home drive only');
        await index.ensure({ otherDrives: true });
        assertTrue(names(index).includes('far.txt'), 'other drives included');
        await index.ensure({ otherDrives: false });
        assertFalse(names(index).includes('far.txt'), 'home drive only again');
        index.destroy();
    });
});

test('FileIndex: a list that is still fresh is not made again', async () => {
    await withHome(async root => {
        let now = 1000;
        const index = indexOf(root, { ttlUs: 600, now: () => now });
        await index.ensure();
        write(root, 'later.txt');

        now += 599;
        await index.ensure();
        assertFalse(names(index).includes('later.txt'), 'still the first list');

        now += 2;
        await index.ensure();
        assertTrue(names(index).includes('later.txt'), 'a new list once the first is old');
        index.destroy();
    });
});

test('FileIndex: asking again while the walk runs does not start a second walk', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        const first = index.ensure();
        const second = index.ensure();
        assertTrue(first === second, 'one walk for both');
        await first;
        assertEqual(index.walks, 1, 'walks');
        index.destroy();
    });
});

test('FileIndex: the old list stays in use until the new one is complete', async () => {
    await withHome(async root => {
        let now = 1000;
        const index = indexOf(root, { ttlUs: 600, now: () => now });
        await index.ensure();
        const before = names(index);

        now += 1000;
        const walk = index.ensure();
        assertDeepEqual(names(index), before, 'during the walk');
        await walk;
        index.destroy();
    });
});

test('FileIndex: the walk stops at the limit and at the depth it was given', async () => {
    await withHome(async root => {
        const shallow = indexOf(root, { depth: 0 });
        await shallow.ensure();
        assertDeepEqual(names(shallow), ['nas', 'notes', 'projects', 'report.pdf', 'shortcut'], 'home itself only');
        shallow.destroy();

        const small = indexOf(root, { limit: 2 });
        await small.ensure();
        assertTrue(small.files.length >= 2 && small.files.length <= 5, `stops after the folder it was in, got ${small.files.length}`);
        small.destroy();
    });
});

test('FileIndex: the list changes its version only when a new list is in', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        const empty = index.version;
        await index.ensure();
        const first = index.version;
        assertTrue(first !== empty, 'a new list');
        await index.ensure();
        assertEqual(index.version, first, 'same list');
        index.destroy();
    });
});

test('FileIndex: clear drops the list, and the next request makes it again', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        await index.ensure();
        index.clear();
        assertDeepEqual(names(index), [], 'dropped');
        await index.ensure();
        assertTrue(names(index).includes('report.pdf'), 'made again');
        index.destroy();
    });
});

test('FileIndex: a walk that was cleared away does not bring its list back', async () => {
    await withHome(async root => {
        const index = indexOf(root);
        const walk = index.ensure();
        index.clear();
        await walk;
        assertDeepEqual(names(index), []);
        index.destroy();
    });
});

test('FileIndex: all docks share one list', () => {
    const first = acquireFileIndex();
    const second = acquireFileIndex();
    assertTrue(first === second, 'same list for both docks');
    releaseFileIndex();
    releaseFileIndex();
    const third = acquireFileIndex();
    assertTrue(third !== first, 'a new one after the last dock let go');
    releaseFileIndex();
});

test('walksOn: on first search, the list is made only by a search', () => {
    assertTrue(walksOn('search', 'search'));
    assertFalse(walksOn('open', 'search'));
    assertFalse(walksOn('login', 'search'));
});

test('walksOn: when the menu opens, an open and a search make the list, login does not', () => {
    assertTrue(walksOn('search', 'open'));
    assertTrue(walksOn('open', 'open'));
    assertFalse(walksOn('login', 'open'));
});

test('walksOn: at login, everything makes the list', () => {
    assertTrue(walksOn('search', 'login'));
    assertTrue(walksOn('open', 'login'));
    assertTrue(walksOn('login', 'login'));
});

test('walksOn: a setting it does not know counts as on first search', () => {
    assertTrue(walksOn('search', 'something-else'));
    assertFalse(walksOn('login', 'something-else'));
});

test('fillNameDetails: the name alone gives the type and an icon, with no file to read', () => {
    const pdf = fillNameDetails({ name: 'report.pdf', isDirectory: false, uri: 'file:///nowhere/report.pdf' });
    assertEqual(pdf.contentType, 'application/pdf');
    assertTrue(pdf.gicon instanceof Gio.Icon, 'an icon');

    const folder = fillNameDetails({ name: 'projects', isDirectory: true, uri: 'file:///nowhere/projects' });
    assertEqual(folder.contentType, 'inode/directory');
});

test('fillNameDetails: a name with no ending is not taken for text', () => {
    const notes = fillNameDetails({ name: 'notes', isDirectory: false, uri: 'file:///nowhere/notes' });
    assertFalse(Gio.content_type_is_a(notes.contentType, 'text/plain'), notes.contentType);
    assertTrue(notes.gicon instanceof Gio.Icon, 'still an icon');
});

test('fillNameDetails: details that are already there are kept', () => {
    const entry = fillNameDetails({ name: 'notes', isDirectory: false, contentType: 'text/plain', gicon: null });
    assertEqual(entry.contentType, 'text/plain');
});

test('typeAndIcon: by name, a text file with no ending stays unknown; by content it is text', async () => {
    await withHome(async root => {
        const file = Gio.File.new_for_path(GLib.build_filenamev([root, 'notes']));

        const byName = file.query_info(describeAttributes(false), Gio.FileQueryInfoFlags.NONE, null);
        assertFalse(Gio.content_type_is_a(typeAndIcon(byName, false).contentType, 'text/plain'), 'by name');

        const byContent = file.query_info(describeAttributes(true), Gio.FileQueryInfoFlags.NONE, null);
        assertTrue(Gio.content_type_is_a(typeAndIcon(byContent, true).contentType, 'text/plain'), 'by content');
    });
});

test('describeAttributes: by name it asks for nothing that needs the file opened', () => {
    assertFalse(describeAttributes(false).includes('standard::content-type'));
    assertFalse(describeAttributes(false).includes('standard::icon'));
    assertTrue(describeAttributes(true).includes('standard::content-type'));
});

test('file search settings: on, on first search, home drive only, type from the name', () => {
    const { defaults } = readShippedDefaults();
    assertEqual(defaults.get('start-menu-file-search'), true, 'file search');
    assertEqual(defaults.get('start-menu-file-index'), 'search', 'when the list is made');
    assertEqual(defaults.get('start-menu-file-other-drives'), false, 'other drives');
    assertEqual(defaults.get('start-menu-file-content-types'), false, 'read file types');
});
