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


// Between the folder and its icon, and between the folder and the edge of the screen across from it.
const ICON_GAP = 20;
const EDGE_MARGIN = 10;


function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
}

/**
 * Where an open folder stands: beside its icon on the dock, away from the edge the dock is on, and
 * inside the area, which is the part of the icon's monitor it may cover.
 */
export function placeFolder(icon, size, area, side) {
    let x = icon.x + icon.width / 2 - size.width / 2;
    let y = icon.y + icon.height / 2 - size.height / 2;
    if (side === 'TOP') y = icon.y + icon.height + ICON_GAP;
    else if (side === 'LEFT') x = icon.x + icon.width + ICON_GAP;
    else if (side === 'RIGHT') x = icon.x - size.width - ICON_GAP;
    else y = icon.y - size.height - ICON_GAP;

    return {
        x: Math.round(clamp(x, area.x + EDGE_MARGIN, area.x + area.width - size.width - EDGE_MARGIN)),
        y: Math.round(clamp(y, area.y + EDGE_MARGIN, area.y + area.height - size.height - (side === 'BOTTOM' ? 0 : ICON_GAP))),
    };
}

/** How high an open folder can be there. */
export function roomForFolder(icon, area, side) {
    if (side === 'TOP') return area.y + area.height - ICON_GAP - (icon.y + icon.height + ICON_GAP);
    if (side === 'LEFT' || side === 'RIGHT') return area.height - EDGE_MARGIN - ICON_GAP;
    return icon.y - ICON_GAP - (area.y + EDGE_MARGIN);
}
