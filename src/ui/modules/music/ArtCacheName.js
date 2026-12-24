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

import GLib from 'gi://GLib';

/**
 * The file an album cover is cached under. The name comes from the whole URL,
 * so two covers never share a file and one cover always gets the same file.
 *
 * @param {string} url where the cover comes from
 * @returns {string} a file name made of digits, the letters a-f and '.jpg'
 */
export function artCacheFileName(url) {
    return `${GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, url, -1)}.jpg`;
}
