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
 * One instance for several users. It is created for the first user and
 * destroyed when the last one lets go.
 */
export class SharedInstance {
    constructor(create, destroy) {
        this._create = create;
        this._destroy = destroy;
        this._instance = null;
        this._users = 0;
    }

    acquire() {
        if (this._users === 0) this._instance = this._create();
        this._users++;
        return this._instance;
    }

    release() {
        if (this._users === 0) return;
        this._users--;
        if (this._users > 0) return;

        const instance = this._instance;
        this._instance = null;
        this._destroy(instance);
    }
}
