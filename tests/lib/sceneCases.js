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


// The zoom scenes that "tests/fixtures/magnifier-scenes.json" holds the numbers of: every zoom
// style with the pointer before, between, on and past the icons, on a horizontal and a vertical
// dock, and one scene for each thing that bends the zoom.
//
// The numbers were taken when the frame function was split up, after tools/measure.sh had
// shown that the dock moved exactly as before. They are there to say when a number changes.
// When a change is meant, write them anew with: gjs -m tests/update-scene-fixture.js

import { makeFrame, makeBuffers, SLOTS, ICON_SIZE } from './sceneFrames.js';
import { computeScene, clusterEnvelopeAt } from '../../src/ui/magnifier/MagnifierScene.js';

const STYLES = ['fluid', 'domino', 'cylinder', 'magnetic', 'jelly', 'coverflow'];
const CURSORS = [70, 130, 220, 380];

function at(cursor) {
    return { cursor, envelope: clusterEnvelopeAt(cursor, SLOTS[0], SLOTS[SLOTS.length - 1], ICON_SIZE) };
}

/** Every case as { name, frameChanges, bufferChanges }, for makeFrame() and makeBuffers(). */
export function sceneCases() {
    const cases = [];
    const add = (name, frameChanges = {}, bufferChanges = {}) => cases.push({ name, frameChanges, bufferChanges });

    for (const style of STYLES) {
        for (const cursor of CURSORS) {
            add(`${style}, bottom, pointer at ${cursor}`, { ...at(cursor), axisVelocity: 0.6, zoom: { style } });
            add(`${style}, left, pointer at ${cursor}`, { ...at(cursor), axisVelocity: -0.6, isVertical: true, dockPosition: 'LEFT', zoom: { style } });
        }
    }

    add('zoom off', { zoom: { enabled: false, max: 1.0 } });
    add('no width push', { ...at(130), zoom: { widthPush: false } });
    add('no rise', { ...at(130), zoom: { rise: 0 } });
    add('top edge', { ...at(130), dockPosition: 'TOP' });
    add('right edge', { ...at(130), isVertical: true, dockPosition: 'RIGHT' });
    add('pointer on the clock', { ...at(130), pointerOnClock: true });
    add('an icon that does not zoom next to the pointer', at(190), { isStatic: [false, false, true, false, false] });
    add('an icon outside the background', at(310), { isUnbounded: [false, false, false, false, true] });
    add('a panel box at the start', at(130), { isPanelBox: [true, false, false, false, false], isStatic: [true, false, false, false, false] });
    add('icons of different sizes', at(200), { sizes: [48, 64, 48, 32, 48] });
    add('icons in another order than their buttons', {
        ...at(200),
        slots: { orderedSlots: [...SLOTS], centersByBtn: [340, 100, 280, 160, 220], orderToBtn: [1, 3, 4, 2, 0], btnToOrder: [4, 0, 3, 1, 2] },
    });
    add('shift left over from the frame before', { ...at(200), previousShift: -12 });
    add('icons held back from the end of the screen', { ...at(310), rowLimits: { start: -1000, end: 380, dockScale: 1 } });
    add('icons held back from the start of the screen', { ...at(130), rowLimits: { start: 60, end: 5000, dockScale: 1 } });
    add('a scaled dock held back from the end of the screen', { ...at(310), origin: 40, rowLimits: { start: -1000, end: 820, dockScale: 2 } });
    add('a panel with no room at its end', { ...at(310), isDynamicPanel: true, panelRoom: { start: 400, end: 6 } });
    add('a panel with no room at its start', { ...at(130), isDynamicPanel: true, panelRoom: { start: 4, end: 400 } });
    add('a gap opening for a dragged-in icon', { ...at(200), gapSpread: 3, gapSpreadTarget: 24 }, { gapOffsets: [0, 0, 5, 9, 9], gapTargets: [0, 0, 24, 24, 24] });
    add('an icon sliding to its new place', { ...at(200), now: 5100 }, { flipOffsets: [0, -60, 60, 0, 0], flipStarts: [null, 5000, 5000, null, null] });
    add('a slide that is over', { ...at(200), now: 5400 }, { flipOffsets: [0, -60, 60, 0, 0], flipStarts: [null, 5000, 5000, null, null] });
    add('during a drag', { ...at(200), isDragging: true });
    add('a short frame', { ...at(200), dt: 8 });
    add('a long frame', { ...at(200), dt: 60 });
    add('the zoom fading out past the last icon', { cursor: 362, envelope: clusterEnvelopeAt(362, SLOTS[0], SLOTS[4], ICON_SIZE), zoom: { style: 'jelly' } });
    add('the last frames after the pointer left', { cursor: 420, envelope: 0 });

    return cases;
}

/** What computeScene() answers for one case, as plain numbers. */
export function snapshotOf({ frameChanges, bufferChanges }) {
    const buffers = makeBuffers(bufferChanges);
    const scene = computeScene(makeFrame(frameChanges), buffers);
    return {
        scene,
        scaleX: [...buffers.scaleX],
        scaleY: [...buffers.scaleY],
        lateral: [...buffers.lateral],
        rise: [...buffers.rise],
        angleX: [...buffers.angleX],
        angleY: [...buffers.angleY],
        angleZ: [...buffers.angleZ],
        gapOffsets: [...buffers.nextGapOffsets],
        flipDone: [...buffers.flipDone],
    };
}
