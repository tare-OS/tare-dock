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
 * Runs one call per key at a time: whoever asks for a key that is already
 * running gets the result of that run.
 */
export class PendingCalls {
    constructor() {
        this._running = new Map();
    }

    run(key, start) {
        let promise = this._running.get(key);
        if (!promise) {
            const forget = () => this._running.delete(key);
            promise = start();
            this._running.set(key, promise);
            promise.then(forget, forget);
        }
        return promise;
    }
}
