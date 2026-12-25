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


import { closeOverviewAtLogin } from '../src/core/LoginOverview.js';
import { test, assertDeepEqual, assertEqual, assertFalse } from './lib/assert.js';


const HIDDEN = 0;
const WINDOW_PICKER = 1;

function createShell({ startingUp = true, overviewVisible = true } = {}) {
    const calls = [];
    const handlers = [];
    const shell = {
        calls,
        handlers,
        layoutManager: {
            _startingUp: startingUp,
            connectObject: (signal, handler, owner) => handlers.push({ signal, handler, owner }),
        },
        overview: {
            visible: overviewVisible,
            hide: () => calls.push('hide'),
        },
        stateAdjustment: {
            lower: HIDDEN,
            value: WINDOW_PICKER,
            // GNOME finishes hiding the overview when this transition stops.
            remove_transition: name => {
                calls.push(`stop ${name}`);
                shell.overview.visible = false;
            },
        },
    };
    return shell;
}

test('LoginOverview: an overview that is already opening is closed at once, without its closing animation', () => {
    const shell = createShell();
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(shell.calls, ['hide', 'stop value']);
    assertFalse(shell.overview.visible);
    assertEqual(shell.stateAdjustment.value, HIDDEN);
    assertEqual(shell.handlers.length, 0);
});

test('LoginOverview: an overview that has not opened yet is closed when the start-up ends', () => {
    const shell = createShell({ overviewVisible: false });
    const owner = {};
    closeOverviewAtLogin({ ...shell, owner });
    assertDeepEqual(shell.calls, []);
    assertEqual(shell.handlers.length, 1);
    assertEqual(shell.handlers[0].signal, 'startup-complete');
    assertEqual(shell.handlers[0].owner, owner);

    shell.overview.visible = true;
    shell.handlers[0].handler();
    assertDeepEqual(shell.calls, ['hide', 'stop value']);
});

test('LoginOverview: nothing is closed when the start-up ends without an overview', () => {
    const shell = createShell({ overviewVisible: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    shell.handlers[0].handler();
    assertDeepEqual(shell.calls, []);
});

test('LoginOverview: an overview the user opened is left alone when the dock is enabled later', () => {
    const shell = createShell({ startingUp: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(shell.calls, []);
    assertEqual(shell.handlers.length, 0);
});

test('LoginOverview: the overview still closes when the shell has no state adjustment to stop', () => {
    const shell = createShell();
    closeOverviewAtLogin({ ...shell, stateAdjustment: null, owner: {} });
    assertDeepEqual(shell.calls, ['hide']);
});
