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
 * GNOME's start-up also waits for the overview's entrance to finish playing, which takes a second
 * more on an overview nobody can see. Until then clicks and shortcuts are ignored, and the other
 * monitors have neither wallpaper nor windows. So the entrance is ended with the overview.
 *
 * A dock that is switched on only after the start-up finds the overview fully open. That one is
 * closed as well, unless somebody has opened it or has begun to use it.
 *
 * Returns a function that calls off a close that is still waiting, or nothing if none is.
 */
export function closeOverviewAtLogin({ layoutManager, overview, stateAdjustment, controls, owner }) {
    const close = () => {
        overview.hide();
        if (!stateAdjustment) return;
        // The overview counts as hidden once this transition stops, whether or not it got to the end.
        stateAdjustment.remove_transition('value');
        stateAdjustment.value = stateAdjustment.lower;
        endStartupAnimations(controls);
    };

    if (!layoutManager._startingUp) {
        if (isUntouchedSinceStartup(overview, stateAdjustment, controls)) close();
        return undefined;
    }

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

/**
 * True for the overview the session started in. GNOME notes the time whenever the overview is
 * opened, but not for that first one. A GNOME that no longer keeps that note gets no answer here.
 */
function isUntouchedSinceStartup(overview, stateAdjustment, controls) {
    if (!overview.visible || overview._activationTime !== 0 || !stateAdjustment) return false;
    const isShowingApps = stateAdjustment.value > stateAdjustment.lower + 1;
    return !isShowingApps && !controls?.searchController?.searchActive;
}

/**
 * Ends what is left of the overview's entrance: it fades in, its search bar drops from the top
 * and its dash rises from the bottom. Each is put where it was heading, or the overview would
 * next open see-through and with its dash off the screen.
 *
 * Only an animation that is running is touched. If GNOME has not begun one, or a later GNOME no
 * longer has it, the start-up ends when GNOME ends it, as it did before.
 */
function endStartupAnimations(controls) {
    const animations = [
        [controls, 'opacity', 255],
        [controls?._searchEntryBin, 'translation_y', 0],
        [controls?.dash, 'translation_y', 0],
    ];
    for (const [actor, property, end] of animations) {
        const transition = property.replace('_', '-');
        if (!actor?.get_transition?.(transition)) continue;
        actor.remove_transition(transition);
        actor[property] = end;
    }
}

/** Counts the frames in which the overview is on screen while the shell starts. */
export function countLoginOverviewFrames({ layoutManager, overview, stage, owner }) {
    if (!Perf.enabled || !layoutManager._startingUp) return;
    stage.connectObject('after-paint', () => {
        if (layoutManager._startingUp && overview.visible) Perf.count('login.overview.frames');
    }, owner);
}
