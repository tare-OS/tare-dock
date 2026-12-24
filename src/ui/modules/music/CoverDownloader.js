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
import Soup from 'gi://Soup';
import GLib from 'gi://GLib';

import { userCacheDir } from '../../../core/DataPaths.js';
import { Perf } from '../../../core/Perf.js';
import { PendingCalls } from '../../../core/PendingCalls.js';
import { SharedInstance } from '../../../core/SharedInstance.js';
import { artCacheFileName } from './ArtCacheName.js';
import { writeArtFile } from './ArtCacheWrite.js';
import { ArtCopies } from './ArtCopies.js';
import { FailedCovers } from './FailedCovers.js';
import { USER_AGENT } from './LyricsClient.js';


Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');
Gio._promisify(Gio.File.prototype, 'query_info_async', 'query_info_finish');

const DOWNLOAD_TIMEOUT_S = 4;


/**
 * Fetches the covers of the songs and keeps them on disk. Every dock shows
 * the same song, so they all ask for the same cover at the same moment: it
 * is downloaded once and each of them gets the same file.
 */
export class CoverDownloader {
    constructor(cacheDir = userCacheDir('music-art')) {
        this._cancellable = new Gio.Cancellable();
        this._cacheDir = cacheDir;
        GLib.mkdir_with_parents(cacheDir, 0o755);

        this._httpSession = new Soup.Session();
        this._httpSession.timeout = DOWNLOAD_TIMEOUT_S;
        this._httpSession.user_agent = USER_AGENT;

        this._failed = new FailedCovers();
        this._downloads = new PendingCalls();
        this._copies = new ArtCopies(cacheDir, this._cancellable);
    }

    // The small copies of a cover on disk that the pill and its popup show.
    getCopies(path) {
        return this._copies.get(path);
    }

    // The path of the cover on disk, or null when it cannot be had.
    getCover(url) {
        if (!this._cancellable) return Promise.resolve(null);
        const path = GLib.build_filenamev([this._cacheDir, artCacheFileName(url)]);
        return this._downloads.run(path, () => this._fetchOnce(url, path));
    }

    async _fetchOnce(url, path) {
        const file = Gio.File.new_for_path(path);
        if (await this._isOnDisk(file)) return path;
        if (!this._cancellable || !this._failed.canTry(url, GLib.get_monotonic_time() / 1000)) return null;

        try {
            const bytes = await this._fetchBytes(url);
            if (bytes && this._cancellable) {
                await writeArtFile(file, bytes, this._cancellable);
                this._failed.noteSuccess(url);
                return path;
            }
        } catch (_e) {
            // Counted as a failure below, unless the downloader itself is going away.
        }
        if (this._cancellable) this._failed.noteFailure(url, GLib.get_monotonic_time() / 1000);
        return null;
    }

    async _isOnDisk(file) {
        try {
            await file.query_info_async('standard::type', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, this._cancellable);
            return true;
        } catch (_e) {
            return false;
        }
    }

    // The picture behind the URL, or null when the server does not have it.
    async _fetchBytes(url) {
        if (Perf.enabled) Perf.count('art.http');
        const msg = Soup.Message.new('GET', url);
        const bytes = await this._httpSession.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancellable);
        return msg.status_code === 200 ? bytes : null;
    }

    destroy() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._httpSession) {
            this._httpSession.abort();
            this._httpSession = null;
        }
    }
}

// One downloader for every dock: they share the downloads and what is known to have failed.
const sharedDownloader = new SharedInstance(() => new CoverDownloader(), downloader => downloader.destroy());

export function acquireCoverDownloader() {
    return sharedDownloader.acquire();
}

export function releaseCoverDownloader() {
    sharedDownloader.release();
}
