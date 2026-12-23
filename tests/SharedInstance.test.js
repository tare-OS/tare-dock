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


import { test, assertEqual } from './lib/assert.js';
import { SharedInstance } from '../src/core/SharedInstance.js';


function counted() {
    const log = { created: 0, destroyed: [] };
    const shared = new SharedInstance(
        () => ({ id: ++log.created }),
        instance => log.destroyed.push(instance.id)
    );
    return { log, shared };
}

test('SharedInstance: a second user gets the instance the first one made', () => {
    const { log, shared } = counted();
    const first = shared.acquire();
    const second = shared.acquire();
    assertEqual(first, second);
    assertEqual(log.created, 1);
});

test('SharedInstance: the instance is destroyed when its last user lets go, not before', () => {
    const { log, shared } = counted();
    shared.acquire();
    shared.acquire();
    shared.release();
    assertEqual(log.destroyed.length, 0, 'after the first release:');
    shared.release();
    assertEqual(log.destroyed.length, 1, 'after the last release:');
    assertEqual(log.destroyed[0], 1);
});

test('SharedInstance: a user that comes after everyone left gets a new instance', () => {
    const { log, shared } = counted();
    shared.acquire();
    shared.release();
    assertEqual(shared.acquire().id, 2);
    assertEqual(log.created, 2);
});

test('SharedInstance: letting go with no user does nothing', () => {
    const { log, shared } = counted();
    shared.release();
    shared.acquire();
    shared.release();
    shared.release();
    assertEqual(log.destroyed.length, 1);
    assertEqual(shared.acquire().id, 2);
});
