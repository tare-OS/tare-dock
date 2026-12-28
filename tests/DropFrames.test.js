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
import { measureDrop } from '../tools/probe/dropFrames.js';


// One painted frame: where the dock's background starts, how long it is, how many icons the dock has.
const frame = (start, length, icons) => ({ start, length, icons });

test('measureDrop gives zero for a background that stays where it is when the icon arrives', () => {
    const frames = [frame(700, 510, 10), frame(700, 510, 10), frame(700, 510, 11), frame(700, 510, 11)];
    assertDeepEqual(measureDrop(frames), { dip: 0, jump: 0, frames: 2 });
});

test('measureDrop reports how far the background shrank below both its size before and its size at the end', () => {
    // Open for the drag at 627, back to rest at 509, zoomed again at 624.
    const frames = [frame(647, 627, 10), frame(647, 627, 11), frame(706, 509, 11), frame(648, 624, 11)];
    assertEqual(measureDrop(frames).dip, 115);
});

test('measureDrop does not call it a dip when the background only settles on a smaller size', () => {
    const frames = [frame(647, 627, 10), frame(648, 625, 11), frame(648, 624, 11)];
    assertEqual(measureDrop(frames).dip, 0);
});

test('measureDrop reports the largest move of the edge between two frames, from the frame the icon arrives', () => {
    const frames = [frame(705, 511, 10), frame(679, 511, 11), frame(690, 510, 11), frame(706, 509, 11)];
    assertEqual(measureDrop(frames).jump, 26);
});

test('measureDrop leaves out what moved before the icon arrived', () => {
    const frames = [frame(732, 457, 10), frame(705, 511, 10), frame(705, 511, 11), frame(706, 509, 11)];
    assertEqual(measureDrop(frames).jump, 1);
});

test('measureDrop rounds to whole pixels', () => {
    const frames = [frame(646.7, 627, 10), frame(620.7, 627, 11), frame(648.2, 624.4, 11)];
    assertDeepEqual(measureDrop(frames), { dip: 0, jump: 28, frames: 2 });
});

test('measureDrop gives null when no icon was added', () => {
    assertEqual(measureDrop([frame(700, 510, 10), frame(700, 510, 10)]), null);
    assertEqual(measureDrop([]), null);
});

test('measureDrop gives null when the first frame already has the new icon, for there is no before', () => {
    assertEqual(measureDrop([frame(700, 510, 11), frame(700, 510, 11)]), null);
});
