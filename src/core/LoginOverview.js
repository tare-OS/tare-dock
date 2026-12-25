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

import { Perf } from './Perf.js';


/**
 * Starts the session on the desktop instead of in GNOME's overview.
 *
 * Since GNOME 50 the shell is already opening the overview by the time it enables extensions, so
 * the overview cannot be prevented from here, only closed. It is closed without its animation:
 * at this point it is still fading in, and playing the way back would only show more of it.
 *
 * It must not be closed before GNOME has laid it out for the first time. GNOME's start-up waits
 * for that layout, a hidden overview is never laid out, and the session would then never start.
 *
 * Returns a function that calls off a close that is still waiting, or nothing if none is.
 */
export function closeOverviewAtLogin({ layoutManager, overview, stateAdjustment, controls, owner }) {
    if (!layoutManager._startingUp) return undefined;

    const close = () => {
        overview.hide();
        if (!stateAdjustment) return;
        // The overview counts as hidden once this transition stops, whether or not it got to the end.
        stateAdjustment.remove_transition('value');
        stateAdjustment.value = stateAdjustment.lower;
    };

    if (overview.visible && controls?.has_allocation?.()) {
        close();
        return undefined;
    }

    // Closes an overview that has not begun to open yet, and any that the wait below did not close.
    layoutManager.connectObject('startup-complete', () => {
        if (overview.visible) close();
    }, owner);

    const layout = controls?.layout_manager;
    if (!overview.visible || typeof layout?.ensureAllocation !== 'function') return undefined;

    let waiting = true;
    layout.ensureAllocation().then(() => {
        if (waiting && layoutManager._startingUp && overview.visible) close();
    }).catch(e => console.error('[Tare Dock] Closing the overview at login failed:', e));
    return () => {
        waiting = false;
    };
}

/** Counts the frames in which the overview is on screen while the shell starts. */
export function countLoginOverviewFrames({ layoutManager, overview, stage, owner }) {
    if (!Perf.enabled || !layoutManager._startingUp) return;
    stage.connectObject('after-paint', () => {
        if (layoutManager._startingUp && overview.visible) Perf.count('login.overview.frames');
    }, owner);
}
