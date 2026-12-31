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
import { test, assertDeepEqual, assertEqual, assertFalse, assertTrue } from './lib/assert.js';


const HIDDEN = 0;
const WINDOW_PICKER = 1;
const APP_GRID = 2;

// An actor part of the way through one of GNOME's start-up animations. Stopping the animation
// leaves the value where it had got to.
function createActor(property, value, animating) {
    const transition = property.replace('_', '-');
    const actor = {
        [property]: value,
        animating,
        get_transition: name => (actor.animating && name === transition ? {} : null),
        remove_transition: name => {
            if (name === transition) actor.animating = false;
        },
    };
    return actor;
}

function isAnimating({ controls }) {
    return [controls, controls._searchEntryBin, controls.dash].map(actor => actor.animating);
}

function createShell({
    startingUp = true, overviewVisible = true, laidOut = true, animating = true,
    activationTime = 0, state = WINDOW_PICKER, searchActive = false,
} = {}) {
    const calls = [];
    const handlers = [];
    const layoutWaiters = [];
    const shell = {
        calls,
        handlers,
        // What GNOME does when the overview's first layout is over: it tells everyone who waits for it.
        finishLayout: async () => {
            layoutWaiters.splice(0).forEach(resolve => resolve());
            await null;
        },
        // The overview fades in while its search bar drops from the top and its dash rises from the bottom.
        controls: Object.assign(createActor('opacity', 120, animating), {
            _searchEntryBin: createActor('translation_y', -40, animating),
            dash: createActor('translation_y', 96, animating),
            has_allocation: () => laidOut,
            searchController: { searchActive },
            layout_manager: {
                ensureAllocation: () => new Promise(resolve => layoutWaiters.push(resolve)),
            },
        }),
        layoutManager: {
            _startingUp: startingUp,
            connectObject: (signal, handler, owner) => handlers.push({ signal, handler, owner }),
        },
        overview: {
            visible: overviewVisible,
            // GNOME notes when someone opens the overview. The one it starts in has 0.
            _activationTime: activationTime,
            hide: () => calls.push('hide'),
        },
        stateAdjustment: {
            lower: HIDDEN,
            value: state,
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
    const shell = createShell({ startingUp: false, animating: false, activationTime: 12.5 });
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(shell.calls, []);
    assertEqual(shell.handlers.length, 0);
});

test('LoginOverview: the overview GNOME started in is closed when the dock is enabled just after the start-up', () => {
    const shell = createShell({ startingUp: false, animating: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(shell.calls, ['hide', 'stop value']);
    assertEqual(shell.stateAdjustment.value, HIDDEN);
    assertEqual(shell.handlers.length, 0);
});

test('LoginOverview: the overview GNOME started in is left alone once the user searches or browses the apps in it', () => {
    for (const used of [{ searchActive: true }, { state: APP_GRID }]) {
        const shell = createShell({ startingUp: false, animating: false, ...used });
        closeOverviewAtLogin({ ...shell, owner: {} });
        assertDeepEqual(shell.calls, []);
    }
});

test('LoginOverview: an overview is left alone when the shell does not tell who opened it', () => {
    const shell = createShell({ startingUp: false, animating: false, activationTime: undefined });
    delete shell.overview._activationTime;
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(shell.calls, []);
});

test('LoginOverview: the overview still closes when the shell has no state adjustment to stop', () => {
    const shell = createShell();
    closeOverviewAtLogin({ ...shell, stateAdjustment: null, owner: {} });
    assertDeepEqual(shell.calls, ['hide']);
});

test('LoginOverview: an overview GNOME has not laid out yet is closed only once it is laid out', async () => {
    const shell = createShell({ laidOut: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    // Hiding it now would cancel the layout GNOME's start-up waits for, and the session would never start.
    assertDeepEqual(shell.calls, []);

    await shell.finishLayout();
    assertDeepEqual(shell.calls, ['hide', 'stop value']);
    assertEqual(shell.stateAdjustment.value, HIDDEN);
});

test('LoginOverview: while the layout is awaited, the end of the start-up closes the overview as well', async () => {
    const shell = createShell({ laidOut: false });
    const owner = {};
    closeOverviewAtLogin({ ...shell, owner });
    assertEqual(shell.handlers.length, 1);
    assertEqual(shell.handlers[0].signal, 'startup-complete');
    assertEqual(shell.handlers[0].owner, owner);

    shell.handlers[0].handler();
    assertDeepEqual(shell.calls, ['hide', 'stop value']);

    await shell.finishLayout();
    assertDeepEqual(shell.calls, ['hide', 'stop value'], 'closed once only');
});

test('LoginOverview: a shell that cannot say when the layout is done has its overview closed when the start-up ends', () => {
    for (const controls of [null, {}, { has_allocation: () => false, layout_manager: {} }]) {
        const shell = createShell();
        closeOverviewAtLogin({ ...shell, controls, owner: {} });
        assertDeepEqual(shell.calls, []);
        assertEqual(shell.handlers.length, 1);

        shell.handlers[0].handler();
        assertDeepEqual(shell.calls, ['hide', 'stop value']);
    }
});

test('LoginOverview: a dock disabled while the layout is awaited closes nothing', async () => {
    const shell = createShell({ laidOut: false });
    const cancel = closeOverviewAtLogin({ ...shell, owner: {} });
    cancel();
    await shell.finishLayout();
    assertDeepEqual(shell.calls, []);
    assertDeepEqual(isAnimating(shell), [true, true, true]);
});

test('LoginOverview: a layout that only comes once the start-up is over closes nothing', async () => {
    const shell = createShell({ laidOut: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    shell.layoutManager._startingUp = false;
    await shell.finishLayout();
    assertDeepEqual(shell.calls, []);
});

test('LoginOverview: the start-up animations GNOME still waits for end when the overview is closed', () => {
    const shell = createShell();
    closeOverviewAtLogin({ ...shell, owner: {} });
    // GNOME's start-up is over only when these are, a second after the overview is already hidden.
    assertDeepEqual(isAnimating(shell), [false, false, false]);
});

test('LoginOverview: a start-up animation that is ended leaves the overview as the animation would have', () => {
    const shell = createShell();
    closeOverviewAtLogin({ ...shell, owner: {} });
    // Left where they were stopped, the overview would open see-through, with its dash off the screen.
    assertEqual(shell.controls.opacity, 255);
    assertEqual(shell.controls._searchEntryBin.translation_y, 0);
    assertEqual(shell.controls.dash.translation_y, 0);
});

test('LoginOverview: the start-up animations run on until an awaited layout closes the overview', async () => {
    const shell = createShell({ laidOut: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertDeepEqual(isAnimating(shell), [true, true, true]);

    await shell.finishLayout();
    assertDeepEqual(isAnimating(shell), [false, false, false]);
    assertEqual(shell.controls.dash.translation_y, 0);
});

test('LoginOverview: what GNOME is not animating is left where it is', () => {
    const shell = createShell({ animating: false });
    closeOverviewAtLogin({ ...shell, owner: {} });
    assertTrue(shell.calls.includes('hide'));
    assertEqual(shell.controls.opacity, 120);
    assertEqual(shell.controls._searchEntryBin.translation_y, -40);
    assertEqual(shell.controls.dash.translation_y, 96);
});
