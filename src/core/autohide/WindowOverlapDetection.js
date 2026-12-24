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


import Meta from 'gi://Meta';

import { isActorAlive } from '../Utils.js';
import { isWindowHidden } from '../Compat.js';
import { rectCovers, rectsIntersect } from './AutoHideGeometry.js';
import { Perf } from '../Perf.js';


const DODGEABLE_WINDOW_TYPES = new Set([
    Meta.WindowType.NORMAL,
    Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG,
]);

const MENU_WINDOW_TYPES = new Set([
    Meta.WindowType.DROPDOWN_MENU,
    Meta.WindowType.POPUP_MENU,
    Meta.WindowType.COMBO,
]);

export function isWindowMaximized(win) {
    return (win.maximized_horizontally && win.maximized_vertically) || win.is_fullscreen();
}

function getDockMonitorIndex(dockUI) {
    const monitorResult = dockUI.monitorManager.getCurrentMonitor();
    return monitorResult ? monitorResult.index : 0;
}

function getVisibleMonitorWindows(dockUI) {
    if (Perf.enabled) Perf.count('autohide.window.scans');
    const activeWs = global.workspace_manager.get_active_workspace();
    if (!activeWs) return [];

    const monitorIndex = getDockMonitorIndex(dockUI);

    return global.display.get_tab_list(Meta.TabList.NORMAL, activeWs).filter(win =>
        !win.minimized &&
        !isWindowHidden(win) &&
        win.get_monitor() === monitorIndex
    );
}

export class WindowOverlapDetection {
    constructor(dockUI) {
        this.dockUI = dockUI;
        this._snapshot = null;
    }

    /**
     * Runs one visibility check, which asks about the same windows several times.
     * Nothing moves or closes them meanwhile, so each list is read only once.
     */
    withSnapshot(check) {
        this._snapshot = {};
        try {
            check();
        } finally {
            this._snapshot = null;
        }
    }

    /** For a check that has just changed the space windows may use. */
    refreshSnapshot() {
        if (this._snapshot) this._snapshot = {};
    }

    _remember(key, read) {
        if (!this._snapshot) return read();
        if (!(key in this._snapshot)) this._snapshot[key] = read();
        return this._snapshot[key];
    }

    getVisibleWindows() {
        return this._remember('visible', () => getVisibleMonitorWindows(this.dockUI));
    }

    getDockRect() {
        if (!this.dockUI || !isActorAlive(this.dockUI.actor)) return null;
        const actor = this.dockUI.actor;
        const [x, y] = actor.get_position();
        return { x, y, width: actor.width, height: actor.height };
    }

    isMenuOverlapping() {
        const dockRect = this.getDockRect();
        if (!dockRect) return false;

        const monitorIndex = getDockMonitorIndex(this.dockUI);
        if (Perf.enabled) Perf.count('autohide.window.scans');

        return global.get_window_actors().some(windowActor => {
            const win = windowActor.get_meta_window();
            return MENU_WINDOW_TYPES.has(win.get_window_type()) &&
                win.get_monitor() === monitorIndex &&
                rectsIntersect(this.dockUI.dockPosition, dockRect, win.get_frame_rect(), 0);
        });
    }

    /**
     * True when a window on screen covers the dock's whole monitor. The
     * compositor may show such a window directly, without drawing the dock.
     */
    isMonitorCovered() {
        return this._remember('covered', () => {
            if (Perf.enabled) Perf.count('autohide.window.scans');
            const monitor = this._getMonitor();
            return global.get_window_actors().some(windowActor => this._covers(windowActor.get_meta_window(), monitor));
        });
    }

    /** True when this one window is on screen and covers the dock's whole monitor. */
    isMonitorCoveredBy(win) {
        return this._covers(win, this._getMonitor());
    }

    _getMonitor() {
        return this.dockUI.monitorManager.getCurrentMonitor()?.monitor;
    }

    _covers(win, monitor) {
        if (!monitor) return true;

        const windowActor = win ? win.get_compositor_private() : null;
        return Boolean(windowActor) && windowActor.visible && rectCovers(win.get_buffer_rect(), monitor);
    }

    shouldHide(mode) {
        if (mode === 'none') return false;
        if (mode === 'always') return true;

        const dockRect = this.getDockRect();
        if (!dockRect) return false;

        const focusWindow = global.display.get_focus_window();

        return this.getVisibleWindows().some(win => {
            if (!DODGEABLE_WINDOW_TYPES.has(win.get_window_type())) return false;

            const isMaximized = isWindowMaximized(win);
            if (mode === 'maximized') return isMaximized;

            const dodgesWindow = mode === 'dodge-all' || (mode === 'intelligent' && win === focusWindow);
            return dodgesWindow && (isMaximized || rectsIntersect(this.dockUI.dockPosition, dockRect, win.get_frame_rect()));
        });
    }
}