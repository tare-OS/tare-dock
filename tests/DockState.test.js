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


import { test, assertEqual, assertDeepEqual, assertTrue } from './lib/assert.js';
import { dockState, DOCK_STATE_FIELDS } from '../src/core/DockState.js';
import { findStateViolations } from './lib/stateRules.js';


function assertThrows(fn, label) {
    let thrown = null;
    try {
        fn();
    } catch (e) {
        thrown = e;
    }
    assertTrue(thrown instanceof TypeError, label);
}


// ---- dockState -------------------------------------------------------------

test('dockState gives one dock the same state every time', () => {
    const dock = {};
    const state = dockState(dock);
    state.isDragging = true;
    assertEqual(dockState(dock).isDragging, true);
    assertTrue(dockState(dock) === state, 'the same object');
});

test('dockState keeps two docks apart', () => {
    const first = {};
    const second = {};
    dockState(first).suppressZoom = true;
    assertEqual(dockState(second).suppressZoom, undefined);
});

test('dockState puts nothing on the dock itself', () => {
    const dock = {};
    dockState(dock).tooltipHoveredIndex = 3;
    assertDeepEqual(Object.keys(dock), []);
});

test('dockState starts every field unset, as a field on the actor was before it was written', () => {
    const state = dockState({});
    assertTrue(DOCK_STATE_FIELDS.length > 0, 'there are fields');
    for (const field of DOCK_STATE_FIELDS) assertEqual(state[field], undefined, field);
});

test('dockState refuses a field it does not list, so that a misspelled name fails where it is written', () => {
    const state = dockState({});
    assertThrows(() => {
        state.isDraging = true;
    }, 'a write to an unknown field throws');
});

test('dockState gives nothing for a dock that is not there', () => {
    assertEqual(dockState(null), undefined);
    assertEqual(dockState(undefined), undefined);
});


// ---- findStateViolations ---------------------------------------------------

const FIELDS = ['isDragging', 'tooltip'];

test('findStateViolations accepts listed fields, read through the call or through a local', () => {
    const source = [
        "import { dockState } from '../../core/DockState.js';",
        'export function f(dockActor) {',
        '    const state = dockState(dockActor);',
        '    if (state.isDragging) return state.tooltip;',
        '    return dockState(dockUI.actor).tooltip && dockState(this.getActor()).isDragging;',
        '}',
    ].join('\n');
    assertDeepEqual(findStateViolations('a.js', source, FIELDS), []);
});

test('findStateViolations reports a field the state does not have, with its line', () => {
    const source = [
        'function f(dockActor) {',
        '    const state = dockState(dockActor);',
        '    state.isDraging = true;',
        '    return dockState(dockUI.actor).toolTip;',
        '}',
    ].join('\n');
    assertDeepEqual(findStateViolations('a.js', source, FIELDS), [
        'a.js:3 uses "isDraging", which is not a field of the dock state (src/core/DockState.js).',
        'a.js:4 uses "toolTip", which is not a field of the dock state (src/core/DockState.js).',
    ]);
});

test('findStateViolations sees a field behind an optional chain', () => {
    const source = 'const state = dockState(dock);\nconst a = state?.nope;\nconst b = dockState(dock)?.nada;';
    assertEqual(findStateViolations('a.js', source, FIELDS).length, 2);
});

test('findStateViolations leaves another "state" alone in a file that never takes the dock state into a local', () => {
    const source = [
        'function f(player) {',
        '    const state = player.read();',
        '    return state.position + dockState(dockActor).isDragging;',
        '}',
    ].join('\n');
    assertDeepEqual(findStateViolations('a.js', source, FIELDS), []);
});

test('findStateViolations does not take a longer name for the local', () => {
    const source = 'const state = dockState(dock);\nconst a = ps.state.x + myState.y + state.tooltip;';
    assertDeepEqual(findStateViolations('a.js', source, FIELDS), []);
});
