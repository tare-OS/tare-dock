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


import { holdForMonitor } from '../src/core/autohide/DockHold.js';
import { test, assertEqual, assertTrue } from './lib/assert.js';


test('a hold without a monitor is for every dock', () => {
    assertEqual(holdForMonitor('hidden', null, 0), 'hidden');
    assertEqual(holdForMonitor('shown', null, 2), 'shown');
});

test('a hold for one monitor leaves the docks on the others alone', () => {
    assertEqual(holdForMonitor('hidden', 1, 1), 'hidden');
    assertEqual(holdForMonitor('hidden', 1, 0), null);
});

test('a hold for the first monitor is not taken for one without a monitor', () => {
    assertEqual(holdForMonitor('hidden', 0, 1), null);
    assertEqual(holdForMonitor('hidden', 0, 0), 'hidden');
});

test('a hold of an unknown kind fails where it is asked for', () => {
    for (const hold of ['Hide', '', null, undefined]) {
        let thrown = null;
        try {
            holdForMonitor(hold, null, 0);
        } catch (e) {
            thrown = e;
        }
        assertTrue(thrown instanceof TypeError, String(hold));
    }
});
