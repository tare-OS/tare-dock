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


// What the dock's background does when an app dropped on the dock becomes an icon, worked out
// from what was on screen in each painted frame. Nothing here needs GNOME Shell.
//
// While the app is held over the dock, the icons part and the background grows to make room.
// The new icon then takes exactly that room, so a good drop leaves the background where it is.

/**
 * frames: one { start, length, icons } for each painted frame, in order: where the background
 *         starts along the dock, how long it is, and how many icons the dock holds.
 *
 * Returns, in whole pixels, from the first frame that has one icon more:
 *   dip:    how far the background got shorter than both its length just before and its length
 *           in the last frame. Settling on a shorter length is not a dip; shrinking and
 *           growing back is.
 *   jump:   the largest move of the background's start between two frames that follow each other.
 *   frames: how many frames that was.
 * Returns null when no icon was added while the frames were taken.
 */
export function measureDrop(frames) {
    if (frames.length === 0) return null;
    const added = frames.findIndex(frame => frame.icons > frames[0].icons);
    if (added < 1) return null;

    const before = frames[added - 1];
    const last = frames[frames.length - 1];
    let shortest = Infinity;
    let jump = 0;
    for (let i = added; i < frames.length; i++) {
        shortest = Math.min(shortest, frames[i].length);
        jump = Math.max(jump, Math.abs(frames[i].start - frames[i - 1].start));
    }
    const dip = Math.max(0, Math.min(before.length, last.length) - shortest);
    return { dip: Math.round(dip), jump: Math.round(jump), frames: frames.length - added };
}
