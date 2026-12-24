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
import GdkPixbuf from 'gi://GdkPixbuf';

import { Perf } from '../../../core/Perf.js';
import { PendingCalls } from '../../../core/PendingCalls.js';
import { writeArtFile } from './ArtCacheWrite.js';


// Four times the 32 px the pill shows, so the cover stays sharp when zoomed and on dense screens.
export const PILL_ART_PX = 128;
// The popup is 395 px high and blurs the cover behind its text.
export const POPUP_ART_PX = 400;

const COPY_PREFIX = 'copy-';
const COPY_ATTRIBUTES = 'standard::size,time::modified,time::modified-usec';

function queryInfo(file, cancellable) {
    return new Promise((resolve, reject) => {
        file.query_info_async(COPY_ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable, (_file, res) => {
            try {
                resolve(file.query_info_finish(res));
            } catch (e) {
                reject(e);
            }
        });
    });
}

function isOnDisk(path, cancellable) {
    return queryInfo(Gio.File.new_for_path(path), cancellable).then(() => true, () => false);
}

function pictureSize(path, cancellable) {
    return new Promise((resolve, reject) => {
        GdkPixbuf.Pixbuf.get_file_info_async(path, cancellable, (_source, res) => {
            try {
                const [format, width, height] = GdkPixbuf.Pixbuf.get_file_info_finish(res);
                if (!format || width < 1 || height < 1) throw new Error(`no picture in ${path}`);
                resolve([width, height]);
            } catch (e) {
                reject(e);
            }
        });
    });
}

function loadScaled(path, width, height, cancellable) {
    return new Promise((resolve, reject) => {
        Gio.File.new_for_path(path).read_async(GLib.PRIORITY_DEFAULT, cancellable, (file, readRes) => {
            let stream;
            try {
                stream = file.read_finish(readRes);
            } catch (e) {
                reject(e);
                return;
            }

            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, width, height, false, cancellable, (_source, res) => {
                stream.close_async(GLib.PRIORITY_LOW, null, () => { });
                try {
                    resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(res));
                } catch (e) {
                    reject(e);
                }
            });
        });
    });
}

function encodePng(pixbuf, cancellable) {
    return new Promise((resolve, reject) => {
        const stream = Gio.MemoryOutputStream.new_resizable();
        pixbuf.save_to_streamv_async(stream, 'png', [], [], cancellable, (_source, res) => {
            try {
                GdkPixbuf.Pixbuf.save_to_stream_finish(res);
                stream.close(null);
                resolve(stream.steal_as_bytes());
            } catch (e) {
                reject(e);
            }
        });
    });
}

/**
 * Makes small copies of the covers for the pill and its popup to show. The
 * shell keeps every picture it has shown in memory, unpacked at the size of
 * the file, until the session ends: about 1.6 MB for a cover of 640 px that
 * the pill shows at 32.
 */
export class ArtCopies {
    constructor(dir, cancellable) {
        this._dir = dir;
        this._cancellable = cancellable;
        this._running = new PendingCalls();
        this.made = 0;
    }

    // The files to show for this cover. Where no copy can be made or none is needed, that is the cover itself.
    get(path) {
        return this._running.run(path, () => this._getCopies(path));
    }

    async _getCopies(path) {
        try {
            // Some players put every cover in the same file, so its time and size are part of the name.
            const info = await queryInfo(Gio.File.new_for_path(path), this._cancellable);
            const version = [path, info.get_size(), info.get_attribute_uint64('time::modified'), info.get_attribute_uint32('time::modified-usec')];
            const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, version.join('|'), -1);
            const pill = this._pathOf(key, 'pill');
            const popup = this._pathOf(key, 'popup');

            const [hasPill, hasPopup] = await Promise.all([pill, popup].map(copy => isOnDisk(copy, this._cancellable)));
            if (hasPill && hasPopup) return { pill, popup };

            const size = await pictureSize(path, this._cancellable);
            const copies = await Promise.all([
                hasPill ? pill : this._make(path, size, PILL_ART_PX, pill),
                hasPopup ? popup : this._make(path, size, POPUP_ART_PX, popup),
            ]);
            if (copies.some(copy => copy !== path)) {
                this.made++;
                if (Perf.enabled) Perf.count('art.copies');
            }
            return { pill: copies[0], popup: copies[1] };
        } catch (_e) {
            return { pill: path, popup: path };
        }
    }

    _pathOf(key, use) {
        return GLib.build_filenamev([this._dir, `${COPY_PREFIX}${key}-${use}.png`]);
    }

    // The shorter side gets the size asked for, because the cover is shown filling a square.
    async _make(path, [width, height], px, copyPath) {
        const scale = px / Math.min(width, height);
        if (scale >= 1) return path;

        const pixbuf = await loadScaled(path, Math.round(width * scale), Math.round(height * scale), this._cancellable);
        await writeArtFile(Gio.File.new_for_path(copyPath), await encodePng(pixbuf, this._cancellable), this._cancellable);
        return copyPath;
    }
}

/**
 * Picks the files to delete from the cover folder.
 *
 * @param {{name: string, time: number}[]} files what is in the folder, with the time each was written
 * @param {number} maxCovers how many covers to keep; the copies for as many covers are kept too
 * @returns {string[]} the names of the oldest covers and copies beyond that
 */
export function artFilesToPrune(files, maxCovers) {
    const newestFirst = [...files].sort((a, b) => b.time - a.time);
    const covers = newestFirst.filter(({ name }) => name.endsWith('.jpg'));
    const copies = newestFirst.filter(({ name }) => name.startsWith(COPY_PREFIX));
    return [...covers.slice(maxCovers), ...copies.slice(2 * maxCovers)].map(({ name }) => name);
}
