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


import { test, assertTrue, assertFalse } from './lib/assert.js';
import { FailedCovers, MAX_FAILED_COVERS } from '../src/ui/modules/music/FailedCovers.js';

const COVER = 'https://covers.example/album/1.jpg';
const OTHER = 'https://covers.example/album/2.jpg';

test('FailedCovers: a cover that has not failed can be tried', () => {
    const failed = new FailedCovers(60000);
    assertTrue(failed.canTry(COVER, 1000));
});

test('FailedCovers: a cover that failed is not tried again before the wait is over', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    assertFalse(failed.canTry(COVER, 1000), 'at once');
    assertFalse(failed.canTry(COVER, 60999), 'just before the wait is over');
});

test('FailedCovers: a cover that failed is tried again once the wait is over', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    assertTrue(failed.canTry(COVER, 61000));
});

test('FailedCovers: a second failure starts the wait again', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    failed.noteFailure(COVER, 61000);
    assertFalse(failed.canTry(COVER, 100000), 'during the second wait');
    assertTrue(failed.canTry(COVER, 121000), 'after the second wait');
});

test('FailedCovers: one failed cover does not hold back another', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    assertTrue(failed.canTry(OTHER, 1000));
});

test('FailedCovers: a cover that was fetched after all is no longer held back', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    failed.noteSuccess(COVER);
    assertTrue(failed.canTry(COVER, 1001));
});

test('FailedCovers: only the newest failures are remembered', () => {
    const failed = new FailedCovers(60000);
    failed.noteFailure(COVER, 1000);
    for (let i = 0; i < MAX_FAILED_COVERS; i++) failed.noteFailure(`https://covers.example/more/${i}.jpg`, 1000);
    assertTrue(failed.canTry(COVER, 1001), 'the oldest was forgotten');
    assertFalse(failed.canTry(`https://covers.example/more/${MAX_FAILED_COVERS - 1}.jpg`, 1001), 'the newest is still held back');
});
