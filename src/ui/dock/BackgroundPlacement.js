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


// Where the dock background is put after a layout. Kept free of shell imports so the
// rule can be tested on its own.

const SAME_PLACE = 0.01;

function isHeadingTo(actor, prop, value) {
    const transition = actor.get_transition(prop);
    const target = transition ? transition.get_interval().peek_final_value() : actor[prop];
    return Math.abs(target - value) < SAME_PLACE;
}

// Puts the background at rect, unless it is already there or on its way there: a resize
// that plays while icons are added or removed would otherwise be cut short by the next
// layout.
export function placeBackground(bg, rect) {
    if (Object.keys(rect).every(prop => isHeadingTo(bg, prop, rect[prop]))) return;

    bg.remove_all_transitions();
    bg.set_position(rect.x, rect.y);
    bg.set_size(rect.width, rect.height);
}
