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

import { test, assertDeepEqual } from './lib/assert.js';


// GNOME Shell keeps every registered class name until the session ends, and names made up from
// the file path are the same in any other dock with this file layout. Naming each class after
// this extension lets it start in a session where such a dock was loaded before.
const PREFIX = 'TareDock';
const REGISTRATION = /registerClass\(\s*(?:\{\s*GTypeName:\s*'(\w+)')?/g;

const repo = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]));

function sourceFiles(dir) {
    const files = [];
    const entries = Gio.File.new_for_path(dir).enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = entries.next_file(null); info; info = entries.next_file(null)) {
        const path = GLib.build_filenamev([dir, info.get_name()]);
        if (info.get_file_type() === Gio.FileType.DIRECTORY) files.push(...sourceFiles(path));
        else if (path.endsWith('.js')) files.push(path);
    }
    return files;
}

function registrations() {
    const found = [];
    const files = [...sourceFiles(GLib.build_filenamev([repo, 'src'])), `${repo}/extension.js`, `${repo}/prefs.js`];
    for (const path of files.sort()) {
        const text = new TextDecoder().decode(GLib.file_get_contents(path)[1]);
        for (const match of text.matchAll(REGISTRATION)) {
            const line = text.slice(0, match.index).split('\n').length;
            found.push({ where: `${path.slice(repo.length + 1)}:${line}`, name: match[1] || null });
        }
    }
    return found;
}

test('GType names: every registered class is named after this extension', () => {
    const unnamed = registrations().filter(entry => !entry.name || !entry.name.startsWith(PREFIX));
    assertDeepEqual(unnamed.map(entry => `${entry.where} ${entry.name || '(name from the file path)'}`), []);
});

test('GType names: no two classes share a name', () => {
    const names = registrations().map(entry => entry.name).filter(Boolean);
    assertDeepEqual(names.filter((name, index) => names.indexOf(name) !== index), []);
});
