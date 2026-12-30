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


// The Music Pill is one of the largest parts of the dock and shows nothing until a media player
// runs, so its code is loaded then and not at login. The docks of all monitors share it.

let MusicPill = null;

/** The class of the Music Pill, or null while its code has not been loaded. */
export function getMusicPillClass() {
    return MusicPill;
}

export async function loadMusicPill() {
    ({ MusicPill } = await import('./MusicPill.js'));
}
