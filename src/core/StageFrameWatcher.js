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
 * Calls back after every frame the shell draws, and asks for no frame of its own.
 * For work that only matters when something on screen has changed, such as keeping
 * a menu next to an icon that may move. Nothing is called while the screen is still.
 * The callback returns false to stop.
 */
export class StageFrameWatcher {
    constructor(callback, stage = global.stage) {
        this._callback = callback;
        this._stage = stage;
        this._isWatching = false;
    }

    setCallback(callback) {
        this._callback = callback;
    }

    start() {
        if (this._isWatching) return;
        this._isWatching = true;
        this._stage.connectObject('after-update', () => {
            if (!this._callback()) this.stop();
        }, this);
    }

    stop() {
        this._isWatching = false;
        this._stage.disconnectObject(this);
    }

    destroy() {
        this.stop();
        this._callback = null;
    }
}
