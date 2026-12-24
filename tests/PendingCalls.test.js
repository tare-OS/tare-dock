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
import { PendingCalls } from '../src/core/PendingCalls.js';


function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

test('PendingCalls: callers that ask for the same key while it runs share one call', async () => {
    const pending = new PendingCalls();
    const work = deferred();
    let started = 0;
    const start = () => {
        started++;
        return work.promise;
    };

    const first = pending.run('song', start);
    const second = pending.run('song', start);
    assertEqual(started, 1);

    work.resolve('lyrics');
    assertEqual(await first, 'lyrics');
    assertEqual(await second, 'lyrics');
});

test('PendingCalls: different keys run on their own', () => {
    const pending = new PendingCalls();
    let started = 0;
    const start = () => {
        started++;
        return deferred().promise;
    };

    pending.run('one', start);
    pending.run('two', start);
    assertEqual(started, 2);
});

test('PendingCalls: once a call has finished, the next one runs again', async () => {
    const pending = new PendingCalls();
    let started = 0;
    const start = () => Promise.resolve(++started);

    assertEqual(await pending.run('song', start), 1);
    assertEqual(await pending.run('song', start), 2);
});

test('PendingCalls: a failed call reaches every caller and is forgotten', async () => {
    const pending = new PendingCalls();
    const work = deferred();
    let started = 0;
    const start = () => {
        started++;
        return work.promise;
    };

    const first = pending.run('song', start).catch(e => e.message);
    const second = pending.run('song', start).catch(e => e.message);
    work.reject(new Error('offline'));
    assertEqual(await first, 'offline');
    assertEqual(await second, 'offline');

    pending.run('song', () => Promise.resolve('again'));
    assertEqual(started, 1, 'calls through the old start:');
    assertEqual(await pending.run('other', () => Promise.resolve('fresh')), 'fresh');
});
