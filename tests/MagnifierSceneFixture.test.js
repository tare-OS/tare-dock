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

import { test } from './lib/assert.js';
import { sceneCases, snapshotOf } from './lib/sceneCases.js';

const UPDATE = 'If the change is meant, run: gjs -m tests/update-scene-fixture.js';
const TOLERANCE = 1e-9;

const fixtureFile = Gio.File.new_for_uri(import.meta.url).get_parent().resolve_relative_path('fixtures/magnifier-scenes.json');
const fixture = JSON.parse(new TextDecoder().decode(fixtureFile.load_contents(null)[1]));

/** The first place where two snapshots differ, as text, or null when they are the same. */
function firstDifference(expected, actual, path = '') {
    if (typeof expected === 'number' && typeof actual === 'number')
        return Math.abs(expected - actual) <= TOLERANCE ? null : `${path}: expected ${expected}, got ${actual}`;
    if (expected !== null && actual !== null && typeof expected === 'object' && typeof actual === 'object') {
        for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
            const difference = firstDifference(expected[key], actual[key], `${path}/${key}`);
            if (difference) return difference;
        }
        return null;
    }
    return expected === actual ? null : `${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;
}

const cases = sceneCases();

test('the scene fixture holds exactly the scenes that are checked', () => {
    const names = cases.map(sceneCase => sceneCase.name).sort();
    const stored = Object.keys(fixture).sort();
    if (JSON.stringify(names) !== JSON.stringify(stored))
        throw new Error(`the fixture has ${stored.length} scenes and the cases are ${names.length}. ${UPDATE}`);
});

for (const sceneCase of cases) {
    test(`scene: ${sceneCase.name}`, () => {
        // Through JSON, as the fixture went, so that -0 and undefined read the same on both sides.
        const actual = JSON.parse(JSON.stringify(snapshotOf(sceneCase)));
        const difference = firstDifference(fixture[sceneCase.name], actual);
        if (difference) throw new Error(`${difference}. ${UPDATE}`);
    });
}
