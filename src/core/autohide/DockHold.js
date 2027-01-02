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


const HOLDS = ['shown', 'hidden'];

/**
 * What a hold that other code asks for means for the dock on one monitor.
 *
 * @param {'shown'|'hidden'} hold where the docks are to stay
 * @param {number|null} heldMonitorIndex the monitor it is for, or null for all of them
 * @param {number} dockMonitorIndex the monitor the dock is on
 * @returns {'shown'|'hidden'|null} null leaves the dock to its own auto-hide
 */
export function holdForMonitor(hold, heldMonitorIndex, dockMonitorIndex) {
    if (!HOLDS.includes(hold)) throw new TypeError(`A dock is held "shown" or "hidden", not "${hold}"`);
    return heldMonitorIndex === null || heldMonitorIndex === dockMonitorIndex ? hold : null;
}
