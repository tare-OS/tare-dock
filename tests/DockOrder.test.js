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
import { mergeDockOrder, mergeHiddenKeys, moveVisibleKey, sortFavorites } from '../src/core/DockOrder.js';


test('mergeHiddenKeys: a key that is not shown stays next to the ones around it', () => {
    assertDeepEqual(mergeHiddenKeys(['a', 'gone', 'b', 'c'], ['a', 'c', 'b'], 'c'), ['a', 'c', 'gone', 'b'], 'c moved forward');
    assertDeepEqual(mergeHiddenKeys(['a', 'b', 'gone'], ['b', 'a'], 'a'), ['b', 'a', 'gone'], 'a moved to the end');
});

test('mergeHiddenKeys: picked up and put back, nothing changes', () => {
    assertDeepEqual(mergeHiddenKeys(['a', 'gone', 'b'], ['a', 'b'], 'a'), ['a', 'gone', 'b'], 'the one before it');
    assertDeepEqual(mergeHiddenKeys(['a', 'gone', 'b'], ['a', 'b'], 'b'), ['a', 'gone', 'b'], 'the one after it');
});

test('mergeHiddenKeys: a key that is not shown does not travel with the one that is moved', () => {
    assertDeepEqual(mergeHiddenKeys(['a', 'gone', 'b', 'c', 'd'], ['b', 'a', 'c', 'd'], 'a'), ['gone', 'b', 'a', 'c', 'd']);
});

test('mergeHiddenKeys: keys that are not shown keep their own order', () => {
    assertDeepEqual(mergeHiddenKeys(['x', 'a', 'y', 'z', 'b'], ['b', 'a'], 'b'), ['b', 'x', 'a', 'y', 'z']);
    assertDeepEqual(mergeHiddenKeys(['x', 'y'], [], null), ['x', 'y'], 'nothing is shown');
});

test('mergeHiddenKeys: a new key goes where it is shown', () => {
    assertDeepEqual(mergeHiddenKeys(['a', 'gone', 'b'], ['a', 'new', 'b'], 'new'), ['a', 'new', 'gone', 'b']);
});

test('moveVisibleKey: the index counts only what is shown', () => {
    assertDeepEqual(moveVisibleKey(['a', 'gone', 'b', 'c'], ['a', 'b', 'c'], 'a', 2), ['gone', 'b', 'c', 'a'], 'to the end');
    assertDeepEqual(moveVisibleKey(['gone', 'a', 'b', 'c'], ['a', 'b', 'c'], 'c', 0), ['c', 'gone', 'a', 'b'], 'to the front');
    assertDeepEqual(moveVisibleKey(['a', 'gone', 'b'], ['a', 'b'], 'b', 1), ['a', 'gone', 'b'], 'where it was');
});

test('mergeDockOrder: an order of its own is kept, what is gone is dropped, what is new comes last', () => {
    assertDeepEqual(mergeDockOrder(['b', 'folder:1', 'old', 'a'], ['a', 'b', 'c'], ['folder:1', 'folder:2'], false),
        ['b', 'folder:1', 'a', 'c', 'folder:2']);
    assertDeepEqual(mergeDockOrder(['a', 'a', 'b'], ['a', 'b'], [], false), ['a', 'b'], 'nothing twice');
});

test('mergeDockOrder: following the pinned apps, folders keep their place and the apps take the new order', () => {
    assertDeepEqual(mergeDockOrder(['a', 'folder:1', 'b', 'c'], ['c', 'a', 'b'], ['folder:1'], true),
        ['c', 'folder:1', 'a', 'b'], 'reordered elsewhere');
    assertDeepEqual(mergeDockOrder(['a', 'folder:1', 'b'], ['a', 'new', 'b'], ['folder:1'], true),
        ['a', 'folder:1', 'new', 'b'], 'pinned elsewhere');
    assertDeepEqual(mergeDockOrder(['a', 'b', 'folder:1', 'c'], ['a', 'c'], ['folder:1'], true),
        ['a', 'folder:1', 'c'], 'unpinned elsewhere');
});

test('sortFavorites: apps take the order of the dock and folders are left out', () => {
    assertDeepEqual(sortFavorites(['a', 'b', 'c'], ['c', 'folder:1', 'a', 'b'], new Set(), 'c'), ['c', 'a', 'b']);
});

test('sortFavorites: an app that is not installed now keeps its place', () => {
    assertDeepEqual(sortFavorites(['a', 'gone', 'b', 'c'], ['a', 'c', 'b'], new Set(), 'c'), ['a', 'c', 'gone', 'b']);
});

test('sortFavorites: apps in folders come last', () => {
    assertDeepEqual(sortFavorites(['a', 'inside', 'b', 'inside2'], ['b', 'a'], new Set(['inside', 'inside2']), 'b'),
        ['b', 'a', 'inside', 'inside2']);
});

test('sortFavorites: an app the dock has just pinned is added', () => {
    assertDeepEqual(sortFavorites(['a', 'b'], ['a', 'new', 'b'], new Set(), 'new'), ['a', 'new', 'b']);
    assertDeepEqual(sortFavorites(['a', 'b'], ['a', 'folder:1', 'b'], new Set(), 'folder:1'), ['a', 'b'], 'a folder is not an app');
    assertDeepEqual(sortFavorites(['a', 'b'], ['a', 'other', 'b'], new Set(), 'a'), ['a', 'b'], 'only the one that was moved');
});
