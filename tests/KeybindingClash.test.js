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

import { test, assertDeepEqual } from './lib/assert.js';
import { clashingBindings } from '../src/core/KeybindingClash.js';


const SHELL = {
    'switch-to-application-1': ['<Super>1'],
    'switch-to-application-2': ['<Super>2'],
    'switch-to-application-3': ['<Super>3'],
};

const CASES = [
    {
        name: 'the default hotkeys clash with the shell shortcuts for the same digits',
        own: ['<Super>1', '<Super>2'],
        others: SHELL,
        want: ['switch-to-application-1', 'switch-to-application-2'],
    },
    {
        name: 'hotkeys moved to another modifier clash with nothing',
        own: ['<Super><Alt>1', '<Super><Alt>2'],
        others: SHELL,
        want: [],
    },
    {
        name: 'the order of the modifiers does not matter',
        own: ['<Shift><Super>1'],
        others: { a: ['<Super><Shift>1'] },
        want: ['a'],
    },
    {
        name: 'upper and lower case do not matter',
        own: ['<super>A'],
        others: { a: ['<Super>a'] },
        want: ['a'],
    },
    {
        name: 'Primary, Ctrl and Control are the same modifier',
        own: ['<Primary>1', '<Ctrl>2'],
        others: { a: ['<Control>1'], b: ['<Control>2'] },
        want: ['a', 'b'],
    },
    {
        name: 'a shortcut that the user switched off clashes with nothing',
        own: ['<Super>1'],
        others: { 'switch-to-application-1': [] },
        want: [],
    },
    {
        name: 'a shortcut is named once even when two of its accelerators clash',
        own: ['<Super>1', '<Alt>1'],
        others: { a: ['<Super>1', '<Alt>1'] },
        want: ['a'],
    },
    {
        name: 'no hotkeys of our own means no clash',
        own: [],
        others: SHELL,
        want: [],
    },
];

for (const { name, own, others, want } of CASES) {
    test(`KeybindingClash: ${name}`, () => {
        assertDeepEqual(clashingBindings(own, others), want);
    });
}
