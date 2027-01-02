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
import { placeFolder, roomForFolder } from '../src/ui/folder-menu/FolderPlacement.js';


// The right one of two monitors, with a top bar on it.
const area = { x: 1920, y: 32, width: 1920, height: 1048 };
const size = { width: 300, height: 200 };
const dockIcon = { x: 2800, y: 1000, width: 50, height: 50 };

test('placeFolder: stands beside its icon, on the side away from the edge', () => {
    assertDeepEqual(placeFolder(dockIcon, size, area, 'BOTTOM'), { x: 2675, y: 780 }, 'bottom');
    assertDeepEqual(placeFolder({ ...dockIcon, y: 40 }, size, area, 'TOP'), { x: 2675, y: 110 }, 'top');
    assertDeepEqual(placeFolder({ ...dockIcon, x: 1930, y: 500 }, size, area, 'LEFT'), { x: 2000, y: 425 }, 'left');
    assertDeepEqual(placeFolder({ ...dockIcon, x: 3780, y: 500 }, size, area, 'RIGHT'), { x: 3460, y: 425 }, 'right');
});

test('placeFolder: stays on the monitor of its icon', () => {
    assertEqual(placeFolder({ ...dockIcon, x: 1925 }, size, area, 'BOTTOM').x, 1930, 'left edge');
    assertEqual(placeFolder({ ...dockIcon, x: 3785 }, size, area, 'BOTTOM').x, 3530, 'right edge');
    assertEqual(placeFolder({ ...dockIcon, x: 1925, y: 1020 }, size, area, 'LEFT').y, 860, 'lower edge');
    assertEqual(placeFolder({ ...dockIcon, x: 1925, y: 40 }, size, area, 'LEFT').y, 42, 'below the top bar');
});

test('roomForFolder: as high as a folder can be and still fit', () => {
    for (const [side, icon] of [
        ['BOTTOM', dockIcon], ['TOP', { ...dockIcon, y: 40 }], ['LEFT', { ...dockIcon, x: 1925, y: 500 }], ['RIGHT', { ...dockIcon, x: 3780, y: 500 }],
    ]) {
        const height = roomForFolder(icon, area, side);
        const { y } = placeFolder(icon, { ...size, height }, area, side);
        assertEqual(y >= area.y + 10 && y + height <= area.y + area.height - 10, true, `${side} fits`);
        assertEqual(height > 900, true, `${side} uses the room`);
    }
});
