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


// A small dock for the tests of the zoom scene: five icons of 48 pixels in a row, their
// centres 60 pixels apart, at the settings a fresh install has apart from a zoom of 2.

import { createSceneBuffers } from '../../src/ui/magnifier/MagnifierScene.js';

export const SLOTS = [100, 160, 220, 280, 340];
export const ICON_SIZE = 48;

const ZOOM = {
    enabled: true,
    max: 2.0,
    style: 'fluid',
    rise: 16,
    widthPush: true,
    iconSize: ICON_SIZE,
    radius: ICON_SIZE * 3.5,
    onlyHovered: false,
    gapFactor: 2.0,
    smoothness: 0.26,
    dominoTilt: 14,
    cylinderAngle: 32,
    magneticStrength: 12,
    jellyStretch: 0.75,
    jellySquish: 0.50,
    coverflowAngle: 38,
};

/** One frame with the pointer resting on the middle icon. "changes" replaces fields; those of "zoom" one by one. */
export function makeFrame(changes = {}) {
    return {
        isVertical: false,
        dockPosition: 'BOTTOM',
        cursor: SLOTS[2],
        previousShift: 0,
        envelope: 1,
        pointerOnClock: false,
        axisVelocity: 0,
        dt: 1000 / 60,
        now: 5000,
        isDragging: false,
        gapSpread: 0,
        gapSpreadTarget: 0,
        slots: {
            orderedSlots: [...SLOTS],
            centersByBtn: [...SLOTS],
            orderToBtn: [0, 1, 2, 3, 4],
            btnToOrder: [0, 1, 2, 3, 4],
        },
        origin: 0,
        rowLimits: null,
        panelRoom: null,
        isDynamicPanel: false,
        ...changes,
        zoom: { ...ZOOM, ...changes.zoom },
    };
}

/** The lists for that dock, filled in as the frame engine fills them. "changes" replaces whole lists. */
export function makeBuffers(changes = {}) {
    const buffers = createSceneBuffers(SLOTS.length);
    buffers.sizes.fill(ICON_SIZE);
    for (const [name, values] of Object.entries(changes)) {
        for (let i = 0; i < values.length; i++) buffers[name][i] = values[i];
    }
    return buffers;
}
