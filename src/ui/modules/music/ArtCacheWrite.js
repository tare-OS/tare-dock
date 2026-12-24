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


import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.File.prototype, 'move_async', 'move_finish');
Gio._promisify(Gio.File.prototype, 'delete_async', 'delete_finish');


/**
 * Saves a cover so that it shows up under its name only when it is whole:
 * every dock looks for the file by that name, and one that looked while it
 * was being written would show half a picture. It is written under a name of
 * its own first and then renamed. The part name ends in .jpg, so a part that
 * a crash left behind goes with the old covers when the cache is pruned.
 */
export async function writeArtFile(file, bytes, cancellable = null) {
    const part = file.get_parent().get_child(`part-${GLib.uuid_string_random()}.jpg`);
    try {
        await part.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable);
        await part.move_async(file, Gio.FileCopyFlags.OVERWRITE, GLib.PRIORITY_DEFAULT, cancellable, null);
    } catch (e) {
        await part.delete_async(GLib.PRIORITY_DEFAULT, null).catch(() => { });
        throw e;
    }
}
