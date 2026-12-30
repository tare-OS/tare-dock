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

/**
 * Films a part of the screen: a picture and what the dock was showing, again and again while
 * a scenario goes on. The pictures are taken one after the other, so a frame that takes long to
 * save delays the next one instead of piling up; "at" is when each was taken, in milliseconds.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';


const MAX_FRAMES = 200;

export class Film {
    constructor(dirPath, area, everyMs, readState) {
        this._dirPath = dirPath;
        this._area = area;
        this._readState = readState;
        this._frames = [];
        this._startedAt = GLib.get_monotonic_time();
        this._isSaving = false;
        GLib.mkdir_with_parents(dirPath, 0o700);
        this._timerId = GLib.timeout_add(GLib.PRIORITY_HIGH, everyMs, () => {
            if (!this._isSaving && this._frames.length < MAX_FRAMES) this._takeFrame();
            return GLib.SOURCE_CONTINUE;
        });
        this._takeFrame();
    }

    _takeFrame() {
        const name = `${String(this._frames.length).padStart(3, '0')}.png`;
        const at = Math.round((GLib.get_monotonic_time() - this._startedAt) / 1000);
        let state;
        try {
            state = this._readState();
        } catch (e) {
            state = { error: e.message };
        }
        const frame = { name, at, state, isSaved: false };
        this._frames.push(frame);
        this._isSaving = true;

        const { x, y, width, height } = this._area;
        const file = Gio.File.new_for_path(GLib.build_filenamev([this._dirPath, name]));
        const stream = file.replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        new Shell.Screenshot().screenshot_area(x, y, width, height, stream, (screenshot, result) => {
            try {
                [frame.isSaved] = screenshot.screenshot_area_finish(result);
                stream.close(null);
            } catch (e) {
                frame.error = e.message;
            }
            this._isSaving = false;
            this._done?.();
        });
    }

    /** Ends the film once its last picture is on disk, and writes the values to film.json. */
    async stop() {
        this.cancel();
        if (this._isSaving) {
            await new Promise(resolve => {
                this._done = resolve;
            });
        }
        const path = GLib.build_filenamev([this._dirPath, 'film.json']);
        GLib.file_set_contents(path, JSON.stringify({ area: this._area, frames: this._frames }));
        const unsaved = this._frames.filter(frame => !frame.isSaved).length;
        if (unsaved > 0) throw new Error(`${unsaved} of the ${this._frames.length} pictures were not saved`);
        return { frames: this._frames.length, ms: this._frames.at(-1).at };
    }

    cancel() {
        if (this._timerId) GLib.source_remove(this._timerId);
        this._timerId = 0;
    }
}
