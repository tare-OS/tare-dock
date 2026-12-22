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

import { test, assertDeepEqual } from './lib/assert.js';
import { getVisibleMounts } from '../src/core/Mounts.js';


const mount = (name, shadowed) => ({ name, is_shadowed: () => shadowed });
const monitor = mounts => ({ get_mounts: () => mounts });
const names = mounts => mounts.map(({ name }) => name);

test('mounts: a shadowed mount is hidden and the order is kept', () => {
    const mounts = [mount('USB stick', false), mount('Phone storage', true), mount('Phone', false)];
    assertDeepEqual(names(getVisibleMounts(monitor(mounts))), ['USB stick', 'Phone']);
});
