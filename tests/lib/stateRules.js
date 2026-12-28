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


// Which names the code may ask a dock's state for. "tests/lint-state.js" reads the source tree
// and hands each file to findStateViolations(); this file only decides.
//
// A dock's state (src/core/DockState.js) refuses a write to a field it does not list, but a
// read of one gives undefined without a word, and the code then takes a wrong turn quietly:
// "is a drag going on" reads as no. So every name is checked against the list here.

const THROUGH_CALL = /\bdockState\((?:[^()]|\([^()]*\))*\)\??\.(\w+)/g;
const TAKES_LOCAL = /\b(?:const|let)\s+state\s*=\s*dockState\(/;
const THROUGH_LOCAL = /(?<![\w.$])state\??\.(\w+)/g;

function lineOf(source, index) {
    return source.slice(0, index).split('\n').length;
}

/**
 * Checks every field a file reads or writes on a dock's state, through dockState(...) or
 * through a local named "state" that holds it. Returns one sentence for each unknown name.
 *
 * A file that never takes the state into such a local may use "state" for something else.
 */
export function findStateViolations(file, source, fields) {
    const known = new Set(fields);
    const patterns = TAKES_LOCAL.test(source) ? [THROUGH_CALL, THROUGH_LOCAL] : [THROUGH_CALL];
    const found = [];
    for (const pattern of patterns) {
        for (const match of source.matchAll(pattern)) {
            if (!known.has(match[1])) found.push({ line: lineOf(source, match.index), name: match[1] });
        }
    }
    found.sort((a, b) => a.line - b.line);
    return found.map(({ line, name }) =>
        `${file}:${line} uses "${name}", which is not a field of the dock state (src/core/DockState.js).`);
}
