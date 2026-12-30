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


// Which file may import which. "tests/lint-imports.js" reads the source tree and hands it to
// findViolations(); the rules themselves are in that script, so that this file only decides.
//
// The extension runs as two programs that cannot see each other: the dock inside GNOME Shell
// ("extension.js", "src/core", "src/ui") and the settings window ("prefs.js", "src/prefs").
// A file that loads a library of the other program fails when it is loaded, and nowhere sooner.

// Only GNOME Shell has these.
const SHELL_LIBRARIES = ['Clutter', 'Cogl', 'Meta', 'Mtk', 'Shell', 'St'];
const SHELL_RESOURCES = 'resource:///org/gnome/shell/';

// Only the settings window has these.
const SETTINGS_LIBRARIES = ['Adw', 'Gdk', 'Gtk'];
const SETTINGS_RESOURCES = 'resource:///org/gnome/Shell/Extensions/';

const IMPORT = /^(?:import|export)\s+(?:[\w\s{},*$]+\sfrom\s+)?['"]([^'"]+)['"]/gm;

/** The targets of the static imports and re-exports of a source file, as they are written. */
export function parseImports(source) {
    return [...source.matchAll(IMPORT)].map(match => match[1]);
}

function isSettingsSide(file) {
    return file === 'prefs.js' || file.startsWith('src/prefs/');
}

function isLocal(target) {
    return !target.includes(':');
}

/** "gi://Gtk?version=4.0" gives "Gtk". Anything that is not a library gives null. */
function libraryName(target) {
    const match = /^gi:\/\/(\w+)/.exec(target);
    return match ? match[1] : null;
}

function isShellOnly(target) {
    return target.startsWith(SHELL_RESOURCES) || SHELL_LIBRARIES.includes(libraryName(target));
}

function isSettingsOnly(target) {
    return target.startsWith(SETTINGS_RESOURCES) || SETTINGS_LIBRARIES.includes(libraryName(target));
}

/** The chain of imports from a file to the first target it can reach that `isWanted` accepts, or null. */
function findChain(graph, start, isWanted) {
    const seen = new Set([start]);
    const queue = [[start]];
    while (queue.length > 0) {
        const chain = queue.shift();
        for (const target of graph.get(chain[chain.length - 1]) ?? []) {
            if (isWanted(target)) return [...chain, target];
            if (!isLocal(target) || seen.has(target)) continue;
            seen.add(target);
            queue.push([...chain, target]);
        }
    }
    return null;
}

/**
 * Checks every import against the rules. Returns one sentence for each import that breaks one.
 *
 * graph: Map of a file to what it imports. Files are paths from the repository root, and so are
 *        the local imports; a library or a resource stays as it is written.
 * rules.shared: files that both programs load.
 * rules.coreToUi: "file -> file" imports from src/core into src/ui that are allowed to stay.
 * rules.shellFree: files that can be loaded, with everything they import, without GNOME Shell.
 * rules.onDemand: files that the dock loads with import(), and only when they are needed. One static
 *        import anywhere on the way from "extension.js" would load them at every login again.
 */
export function findViolations(graph, rules) {
    const violations = [];
    const shared = new Set(rules.shared);
    const allowedCoreToUi = new Set(rules.coreToUi);
    const foundCoreToUi = new Set();

    for (const [file, targets] of graph) {
        const settingsSide = isSettingsSide(file);
        for (const target of targets) {
            if (settingsSide || shared.has(file)) {
                if (isShellOnly(target))
                    violations.push(`${file} imports ${target}, which only GNOME Shell has, but the settings window loads this file.`);
                else if (isLocal(target) && !isSettingsSide(target) && !shared.has(target))
                    violations.push(`${file} imports ${target}, which belongs to the dock, but the settings window loads this file. Only src/prefs and the shared files are open to it.`);
            }
            if (!settingsSide) {
                if (isSettingsOnly(target))
                    violations.push(`${file} imports ${target}, which only the settings window has, but GNOME Shell loads this file.`);
                else if (isLocal(target) && isSettingsSide(target))
                    violations.push(`${file} imports ${target}, which belongs to the settings window, but GNOME Shell loads this file.`);
            }
            if (file.startsWith('src/core/') && target.startsWith('src/ui/')) {
                const edge = `${file} -> ${target}`;
                foundCoreToUi.add(edge);
                if (!allowedCoreToUi.has(edge))
                    violations.push(`${file} imports ${target}: src/core may not depend on src/ui. Move the shared part into src/core, or pass it in from the caller.`);
            }
        }
    }

    for (const edge of allowedCoreToUi) {
        if (!foundCoreToUi.has(edge))
            violations.push(`The import "${edge}" is gone. Remove it from the list of allowed core to ui imports, so that it cannot come back.`);
    }

    for (const file of rules.shellFree) {
        if (!graph.has(file)) {
            violations.push(`${file} is listed as free of GNOME Shell, but there is no such file.`);
            continue;
        }
        const chain = findChain(graph, file, isShellOnly);
        if (chain)
            violations.push(`${file} must load without GNOME Shell, but reaches a shell library: ${chain.join(' -> ')}`);
    }

    for (const file of rules.onDemand) {
        if (!graph.has(file)) {
            violations.push(`${file} is listed as loaded only when needed, but there is no such file.`);
            continue;
        }
        const chain = findChain(graph, 'extension.js', target => target === file);
        if (chain)
            violations.push(`${file} must be loaded only when needed, with import(), but is loaded at login: ${chain.join(' -> ')}`);
    }

    return violations;
}
