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


// Checks that the build runner has every library the tests load. A desktop has them all, so a
// missing one would otherwise only show up on GitHub. Run it with "make check".

import Gio from 'gi://Gio';
import System from 'system';

const INSTALL_SCRIPT = '.github/scripts/install-build-tools.sh';

// These come with gjs itself.
const BUILT_IN = ['GLib', 'GObject', 'Gio'];

const LOCAL_IMPORT = /^(?:import|export)\s+(?:[\w\s{},*]+\sfrom\s+)?['"](\.[^'"]+)['"]/gm;
const LIBRARY_IMPORT = /^import\s+(?:[\w\s{},*]+\sfrom\s+)?['"]gi:\/\/(\w+)/gm;

const repo = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();

function read(file) {
    return new TextDecoder().decode(file.load_contents(null)[1]);
}

/** Follows the imports from a file. Returns a Map of library name to the first file that loads it. */
function findLibraries(entry) {
    const libraries = new Map();
    const seen = new Set();
    const queue = [entry];
    while (queue.length > 0) {
        const file = queue.pop();
        if (seen.has(file.get_path())) continue;
        seen.add(file.get_path());

        const source = read(file);
        for (const [, name] of source.matchAll(LIBRARY_IMPORT))
            if (!libraries.has(name)) libraries.set(name, repo.get_relative_path(file));
        for (const [, path] of source.matchAll(LOCAL_IMPORT))
            queue.push(file.get_parent().resolve_relative_path(path));
    }
    return libraries;
}

const packages = read(repo.resolve_relative_path(INSTALL_SCRIPT)).match(/^\s*gir1\.2-\S+$/gm) ?? [];
const isInstalled = name => packages.some(line => line.trim().startsWith(`gir1.2-${name.toLowerCase()}-`));

let missing = 0;
for (const [name, file] of findLibraries(repo.resolve_relative_path('tests/run.js'))) {
    if (BUILT_IN.includes(name) || isInstalled(name)) continue;
    missing++;
    printerr(`ERROR: the tests load ${name} (from ${file}), but ${INSTALL_SCRIPT} has no gir1.2-${name.toLowerCase()}-* package.`);
}

if (missing > 0) System.exit(1);
print('OK: the build runner has every library the tests load.');
