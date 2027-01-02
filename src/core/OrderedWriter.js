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


/**
 * Writes files without blocking, one write at a time for each file. Two writes that run at once
 * can finish in either order, and the older one could be the one that stays.
 */
export class OrderedWriter {
    constructor() {
        // The text each file that is being written is to get next, or null.
        this._next = new Map();
    }

    get isBusy() {
        return this._next.size > 0;
    }

    /** A text that is still waiting for its turn is replaced by this one. */
    write(path, text) {
        const isWriting = this._next.has(path);
        this._next.set(path, isWriting ? text : null);
        if (!isWriting) this._start(path, text);
    }

    _start(path, text) {
        GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);

        Gio.File.new_for_path(path).replace_contents_bytes_async(
            new GLib.Bytes(new TextEncoder().encode(text)),
            null,
            false,
            Gio.FileCreateFlags.REPLACE_DESTINATION,
            null,
            (file, result) => {
                try {
                    file.replace_contents_finish(result);
                } catch (e) {
                    console.error(`[Tare Dock] Failed to write ${path}: ${e.message}`);
                }
                this._continue(path);
            });
    }

    _continue(path) {
        const text = this._next.get(path);
        if (text === null) {
            this._next.delete(path);
            return;
        }
        this._next.set(path, null);
        this._start(path, text);
    }
}
