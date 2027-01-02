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


// Checks that no file imports across a boundary it must not cross. Run it with "make check".
// What a boundary is, and why, is in "tests/lib/importRules.js".

import Gio from 'gi://Gio';
import System from 'system';

import { parseImports, findViolations } from './lib/importRules.js';

const RULES = {
    // Loaded by the dock and by the settings window, so they may use only what both have.
    shared: [
        'src/core/DataPaths.js',
        'src/core/SettingsMigration.js',
    ],

    // src/core is what the rest is built on, so it may not depend on src/ui. These imports did
    // when the check was added. Nothing may be added here: the list only gets shorter.
    coreToUi: [
        'src/core/MultiMonitorController.js -> src/ui/dock/DockUI.js',
        'src/core/panel/AppletReorder.js -> src/ui/DragDrop.js',
        'src/core/panel/TrayMenu.js -> src/ui/blur/BlurPanel.js',
        'src/core/panel/TrayMenu.js -> src/ui/dock/DockThemeResolver.js',
        'src/core/panel/TrayMenu.js -> src/ui/shared/MenuShape.js',
    ],

    // Arithmetic that decides what the dock shows. It must stay loadable without GNOME Shell,
    // with everything it imports, so that the tests can check every number it gives.
    shellFree: [
        'src/core/DockState.js',
        'src/ui/magnifier/MagnifierMath.js',
        'src/ui/magnifier/MagnifierScene.js',
    ],

    // Loaded with import(), so that a login does not compile them for nothing: the start menu when
    // it is turned on, the Music Pill when the first media player runs.
    onDemand: [
        'src/ui/modules/MusicPill.js',
        'src/ui/startmenu/StartMenu.js',
    ],
};

const ENTRIES = ['extension.js', 'prefs.js'];
const SOURCE_DIR = 'src';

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

function readImports(file) {
    const source = new TextDecoder().decode(file.load_contents(null)[1]);
    return parseImports(source).map(target =>
        target.startsWith('.') ? repo.get_relative_path(file.get_parent().resolve_relative_path(target)) : target);
}

const files = [...ENTRIES.map(name => repo.get_child(name)), ...listSources(repo.get_child(SOURCE_DIR))];
const graph = new Map(files.map(file => [repo.get_relative_path(file), readImports(file)]));

const violations = findViolations(graph, RULES);
for (const violation of violations) printerr(`ERROR: ${violation}`);

if (violations.length > 0) System.exit(1);
print(`OK: ${graph.size} files import only what they may.`);
