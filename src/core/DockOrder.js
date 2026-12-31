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


const FOLDER_KEY = 'folder:';

function isSameOrder(keys, others) {
    return keys.length === others.length && keys.every((key, index) => key === others[index]);
}

/**
 * The saved order after the keys that are shown got a new one. Keys that are not shown, like an
 * app that is not installed at the moment, keep their place behind the key before them. That is
 * never the key that was moved, or they would travel with it.
 */
export function mergeHiddenKeys(savedOrder, visibleKeys, movedKey = null) {
    const visible = new Set(visibleKeys);
    if (isSameOrder(savedOrder.filter(key => visible.has(key)), visibleKeys)) return [...savedOrder];

    const hiddenAfter = new Map();
    let anchor = null;

    savedOrder.forEach(key => {
        if (visible.has(key)) {
            if (key !== movedKey) anchor = key;
            return;
        }
        if (!hiddenAfter.has(anchor)) hiddenAfter.set(anchor, []);
        hiddenAfter.get(anchor).push(key);
    });

    const merged = [];
    let pending = hiddenAfter.get(null) || [];
    visibleKeys.forEach(key => {
        if (key !== movedKey) {
            merged.push(...pending);
            pending = [];
        }
        merged.push(key);
        if (hiddenAfter.has(key)) pending = pending.concat(hiddenAfter.get(key));
    });
    merged.push(...pending);
    return merged;
}

/** The saved order after one key was moved to an index among the keys that are shown. */
export function moveVisibleKey(savedOrder, visibleKeys, movedKey, index) {
    const order = visibleKeys.filter(key => key !== movedKey);
    order.splice(index, 0, movedKey);
    return mergeHiddenKeys(savedOrder, order, movedKey);
}

/**
 * The order of the pinned part of the dock: the saved one without what is gone, with what is new
 * at the end. With isFollowingPinned, folders keep their place and the apps around them take the
 * order of pinnedIds.
 */
export function mergeDockOrder(savedOrder, pinnedIds, folderKeys, isFollowingPinned) {
    const known = new Set([...pinnedIds, ...folderKeys]);
    const order = [...new Set([...savedOrder.filter(key => known.has(key)), ...known])];
    if (!isFollowingPinned) return order;

    const nextPinned = [...new Set(pinnedIds)];
    return order.map(key => (key.startsWith(FOLDER_KEY) ? key : nextPinned.shift()));
}

/**
 * GNOME's favourites in the order of the dock, with the apps in folders last. The key that was
 * moved is added when it is an app the list does not have yet.
 */
export function sortFavorites(favorites, dockOrder, folderApps, movedKey = null) {
    const standalone = favorites.filter(id => !folderApps.has(id));
    const known = new Set(standalone);
    if (movedKey && !movedKey.startsWith(FOLDER_KEY) && !folderApps.has(movedKey)) known.add(movedKey);

    const listed = dockOrder.filter(key => known.has(key));
    return [...mergeHiddenKeys(standalone, listed, movedKey), ...favorites.filter(id => folderApps.has(id))];
}
