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


export const COVER_RETRY_MS = 60000;
export const MAX_FAILED_COVERS = 50;

/**
 * Remembers which covers could not be fetched and when, so that a cover that
 * is missing, or a network that is down, is asked again only after a while
 * and not at every pause, resume and new song.
 */
export class FailedCovers {
    constructor(retryMs = COVER_RETRY_MS) {
        this._retryMs = retryMs;
        this._failedAt = new Map();
    }

    canTry(url, nowMs) {
        const failedAt = this._failedAt.get(url);
        return failedAt === undefined || nowMs - failedAt >= this._retryMs;
    }

    noteFailure(url, nowMs) {
        this._failedAt.delete(url);
        this._failedAt.set(url, nowMs);
        for (const oldest of this._failedAt.keys()) {
            if (this._failedAt.size <= MAX_FAILED_COVERS) break;
            this._failedAt.delete(oldest);
        }
    }

    noteSuccess(url) {
        this._failedAt.delete(url);
    }
}
