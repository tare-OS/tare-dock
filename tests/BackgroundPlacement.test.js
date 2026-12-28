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


import { test, assertEqual, assertDeepEqual } from './lib/assert.js';
import { placeBackground } from '../src/ui/dock/BackgroundPlacement.js';


const PLACE = { x: 100, y: 200, width: 800, height: 60 };

// A background like the shell's actor: it is somewhere, and each side that is being
// animated has a transition that knows where that side will end up.
function createFakeBg(rect, heading = {}) {
    const calls = [];
    const bg = {
        ...rect,
        heading: { ...heading },
        get_transition(prop) {
            if (!(prop in this.heading)) return null;
            return { get_interval: () => ({ peek_final_value: () => this.heading[prop] }) };
        },
        remove_all_transitions() {
            calls.push('stop');
            this.heading = {};
        },
        set_position(x, y) {
            calls.push('position');
            Object.assign(this, { x, y });
        },
        set_size(width, height) {
            calls.push('size');
            Object.assign(this, { width, height });
        },
    };
    return { bg, calls };
}

const rectOf = bg => ({ x: bg.x, y: bg.y, width: bg.width, height: bg.height });

test('placeBackground: a background at rest elsewhere is put in the new place', () => {
    const { bg } = createFakeBg({ x: 10, y: 200, width: 700, height: 60 });
    placeBackground(bg, PLACE);
    assertDeepEqual(rectOf(bg), PLACE);
});

test('placeBackground: a background already animating to that place is left alone', () => {
    const start = { x: 10, y: 200, width: 700, height: 60 };
    const { bg, calls } = createFakeBg(start, PLACE);
    placeBackground(bg, PLACE);
    assertEqual(calls.length, 0, 'calls');
    assertDeepEqual(rectOf(bg), start, 'still where the animation has it');
    assertDeepEqual(bg.heading, PLACE, 'animation still running');
});

test('placeBackground: only the sides that differ need to be animating', () => {
    const start = { ...PLACE, x: 60, width: 880 };
    const { bg, calls } = createFakeBg(start, { x: PLACE.x, width: PLACE.width });
    placeBackground(bg, PLACE);
    assertEqual(calls.length, 0, 'calls');
});

test('placeBackground: a background animating to another place is stopped and moved', () => {
    const { bg, calls } = createFakeBg({ x: 10, y: 200, width: 700, height: 60 }, { ...PLACE, width: 760 });
    placeBackground(bg, PLACE);
    assertEqual(calls[0], 'stop', 'the old animation is stopped first');
    assertDeepEqual(rectOf(bg), PLACE);
});

test('placeBackground: a background at rest in that place is not touched', () => {
    const { bg, calls } = createFakeBg(PLACE);
    placeBackground(bg, PLACE);
    assertEqual(calls.length, 0, 'calls');
});
