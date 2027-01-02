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


// Checks that the code asks a dock's state only for fields it has. Run it with "make check".
// Why that needs checking is in "tests/lib/stateRules.js".

import Gio from 'gi://Gio';
import System from 'system';

import { DOCK_STATE_FIELDS } from '../src/core/DockState.js';
import { findStateViolations } from './lib/stateRules.js';

// The probe reads the dock's state to record what the hover zoom shows.
const SOURCE_DIRS = ['src', 'tools/probe'];

const repo = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();

/** Every .js file in a folder and the folders below it. */
function listSources(dir, found = []) {
    const children = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
    for (const info of children) {
        const child = dir.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY) listSources(child, found);
        else if (info.get_name().endsWith('.js')) found.push(child);
    }
    return found;
}

const files = SOURCE_DIRS.flatMap(name => listSources(repo.get_child(name)));
const violations = files.flatMap(file => {
    const source = new TextDecoder().decode(file.load_contents(null)[1]);
    return findStateViolations(repo.get_relative_path(file), source, DOCK_STATE_FIELDS);
});
for (const violation of violations) printerr(`ERROR: ${violation}`);

if (violations.length > 0) System.exit(1);
print(`OK: ${files.length} files ask the dock state only for the ${DOCK_STATE_FIELDS.length} fields it has.`);
