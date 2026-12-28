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


import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { resetMagnification } from './MagnifierReset.js';
import { Perf } from '../../core/Perf.js';
import { dockState } from '../../core/DockState.js';


const OVERLAY_SIGNAL_OWNER = {};
let _overlayGroup = null;
let _contextMenuOverlays = null;
let _startMenuOverlays = null;

function _dropOverlays() {
    _contextMenuOverlays = null;
    _startMenuOverlays = null;
}

// Menus put an overlay into the UI group while they are open, and the zoom
// asks about them on every frame. An overlay has its style class from the
// moment it is created, so one scan finds them all and stays right until the
// group gains or loses a child. Whether an overlay is showing is still asked
// each time.
function _findOverlays() {
    const group = Main.layoutManager.uiGroup;
    if (_overlayGroup !== group) {
        resetMagnifierState();
        _overlayGroup = group;
        group.connectObject('child-added', _dropOverlays, 'child-removed', _dropOverlays, OVERLAY_SIGNAL_OWNER);
    }
    if (_contextMenuOverlays) return;

    if (Perf.enabled) Perf.count('uigroup.scans');
    _contextMenuOverlays = [];
    _startMenuOverlays = [];
    const children = group.get_children();
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const styleClass = child.style_class;
        if (!styleClass) continue;
        if (styleClass.includes('context-menu-overlay')) _contextMenuOverlays.push(child);
        if (styleClass.includes('dhruva-start-overlay')) _startMenuOverlays.push(child);
    }
}

export function isContextMenuOpen() {
    _findOverlays();
    for (let i = 0; i < _contextMenuOverlays.length; i++) {
        const overlay = _contextMenuOverlays[i];
        if (overlay.mapped && overlay.visible) return true;
    }
    return false;
}

export function isStartMenuOpen() {
    _findOverlays();
    for (let i = 0; i < _startMenuOverlays.length; i++) {
        if (_startMenuOverlays[i].visible) return true;
    }
    return false;
}

export function resetMagnifierState() {
    if (_overlayGroup) _overlayGroup.disconnectObject(OVERLAY_SIGNAL_OWNER);
    _overlayGroup = null;
    _dropOverlays();
}

export function setMagnifierPauseState(dockActor, reason, isPaused) {
    if (!dockActor) return;
    const state = dockState(dockActor);

    if (!state.pauseReasons) {
        state.pauseReasons = new Set();
    }

    if (isPaused) {
        state.pauseReasons.add(reason);
        state.suppressZoom = true;
        resetMagnification(dockActor);
    } else {
        state.pauseReasons.delete(reason);
        if (state.pauseReasons.size === 0) {
            state.suppressZoom = false;
        }
    }
}