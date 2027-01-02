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


import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';

import { isActorAlive } from '../../core/Utils.js';
import { getDockButtons, forgetAwayReach } from './MagnifierMath.js';
import { isFullBarLayout } from '../../core/LayoutMode.js';
import { TimeoutTracker } from '../../core/TimeoutTracker.js';
import { setCrispIconHiRes } from '../dock/DockButtonBase.js';
import { clearTooltipDelay, hideTooltip } from './MagnifierTooltip.js';
import { Perf } from '../../core/Perf.js';
import { dockState } from '../../core/DockState.js';


export function resetMagnification(dockActor, duration = 200, lockEngine = false) {
    const state = dockState(dockActor);
    if (!isActorAlive(dockActor)) return;
    if (Perf.enabled) Perf.count('zoom.resets');

    state.isZoomActive = false;
    state.needsFrames = false;
    state.motionPending = false;

    hideTooltip(dockActor);
    clearTooltipDelay(dockActor);

    if (lockEngine) {
        state.suppressZoom = true;
        if (state.suppressTimerId && state.timers) {
            state.timers.remove(state.suppressTimerId);
        }
        if (!state.timers) state.timers = new TimeoutTracker();
        state.suppressTimerId = state.timers.addTimeout(GLib.PRIORITY_DEFAULT, duration + 80, () => {
            state.suppressTimerId = null;
            state.suppressZoom = false;
            return GLib.SOURCE_REMOVE;
        });
    }

    state.buffers = null;
    state.pointerState = null;

    const btns = (dockActor._dockUI && dockActor._dockUI._actorRegistry && dockActor._dockUI._actorRegistry.size > 0)
        ? Array.from(dockActor._dockUI._actorRegistry.values()).map(e => e.actor).filter(Boolean)
        : getDockButtons(dockActor);

    for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (!isActorAlive(b)) continue;

        b._flipOffset = 0;
        b._flipStartTime = null;

        b.ease({
            scale_x: 1.0,
            scale_y: 1.0,
            translation_x: 0,
            translation_y: 0,
            rotation_angle_z: 0,
            rotation_angle_y: 0,
            rotation_angle_x: 0,
            duration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => setCrispIconHiRes(b, false)
        });

        const appBox = b.get_child ? b.get_child() : null;
        if (appBox && appBox.get_children) {
            const kids = appBox.get_children();
            for (let j = 0; j < kids.length; j++) {
                const c = kids[j];
                if (!isActorAlive(c)) continue;
                c.remove_all_transitions();

                c.rotation_angle_z = 0;
                c.rotation_angle_y = 0;
                c.rotation_angle_x = 0;

                if (c._isIndicator) {
                    c.ease({
                        scale_x: c._baseScaleX !== undefined ? c._baseScaleX : 1.0,
                        scale_y: c._baseScaleY !== undefined ? c._baseScaleY : 1.0,
                        translation_x: c._baseTx || 0,
                        translation_y: c._baseTy || 0,
                        duration,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD
                    });
                } else if (c._isHoverBg) {
                    const targetSx = c._baseScaleX ? c._baseScaleX : 1.0;
                    const targetSy = c._baseScaleY ? c._baseScaleY : 1.0;
                    c.ease({
                        scale_x: targetSx,
                        scale_y: targetSy,
                        translation_x: 0,
                        translation_y: 0,
                        duration,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD
                    });
                } else {
                    c.ease({
                        scale_x: 1.0,
                        scale_y: 1.0,
                        translation_x: c._baseTx ? c._baseTx : 0,
                        translation_y: c._baseTy ? c._baseTy : 0,
                        duration,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD
                    });
                }
            }
        }
    }

    const isFullBar = isFullBarLayout();

    if (isActorAlive(dockActor.bgActor) && !isFullBar) {
        dockActor.bgActor.remove_all_transitions();
        dockActor.bgActor.scale_x = 1.0;
        dockActor.bgActor.scale_y = 1.0;
        dockActor.bgActor.translation_x = 0;
        dockActor.bgActor.translation_y = 0;

        const baseX = dockActor.bgActor._baseX !== undefined ? dockActor.bgActor._baseX : dockActor.bgActor.x;
        const baseY = dockActor.bgActor._baseY !== undefined ? dockActor.bgActor._baseY : dockActor.bgActor.y;
        const baseW = dockActor.bgActor._baseW || dockActor.bgActor.width;
        const baseH = dockActor.bgActor._baseH || dockActor.bgActor.height;

        if (duration === 0) {
            dockActor.bgActor.set_position(baseX, baseY);
            dockActor.bgActor.set_size(baseW, baseH);
            if (dockActor._dockUI && dockActor._dockUI.dockBlur) {
                dockActor._dockUI.dockBlur.syncGeometry();
            }
        } else {
            dockActor.bgActor.ease({
                x: baseX,
                y: baseY,
                width: baseW,
                height: baseH,
                duration,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onUpdate: () => {
                    if (dockActor._dockUI && dockActor._dockUI.dockBlur) {
                        dockActor._dockUI.dockBlur.syncGeometry();
                    }
                },
                onStopped: () => {
                    if (isActorAlive(dockActor.bgActor)) dockActor.bgActor._isMagResetting = false;
                    if (dockActor._dockUI && dockActor._dockUI.dockBlur) {
                        dockActor._dockUI.dockBlur.syncGeometry();
                    }
                }
            });
            dockActor.bgActor._isMagResetting = true;
        }
    } else if (isActorAlive(dockActor.bgActor) && isFullBar) {
        dockActor.bgActor.remove_all_transitions();
        dockActor.bgActor.scale_x = 1.0;
        dockActor.bgActor.scale_y = 1.0;
        dockActor.bgActor.translation_x = 0;
        dockActor.bgActor.translation_y = 0;
    }

    state.structureChanged = false;
}

// Stops every timer and frame callback of a dock. It touches no actor, so it is safe while the
// dock is being destroyed.
export function stopMagnifierTimers(state) {
    if (state.timers) {
        if (state.leaveCheckId) state.timers.remove(state.leaveCheckId);
        if (state.postClickTimerId) state.timers.remove(state.postClickTimerId);
        if (state.suppressTimerId) state.timers.remove(state.suppressTimerId);
        if (state.tooltipWatchId) state.timers.remove(state.tooltipWatchId);
        if (state.tooltipDelayId) state.timers.remove(state.tooltipDelayId);
        if (state.tooltipLeaveIdleId) state.timers.remove(state.tooltipLeaveIdleId);

        state.timers.destroy();
        state.timers = null;
    }

    state.leaveCheckId = 0;
    state.postClickTimerId = 0;
    state.suppressTimerId = 0;
    state.tooltipWatchId = 0;
    state.tooltipDelayId = 0;
    state.tooltipLeaveIdleId = 0;

    if (state.ticker) {
        state.ticker.destroy();
        state.ticker = null;
    }
    if (state.tooltipTicker) {
        state.tooltipTicker.destroy();
        state.tooltipTicker = null;
    }
    if (state.dragTicker) {
        state.dragTicker.destroy();
        state.dragTicker = null;
    }
}

export function teardownMagnification(dockActor) {
    const state = dockState(dockActor);
    if (isActorAlive(dockActor)) {
        state.suppressZoom = false;
        resetMagnification(dockActor, 0, false);

        stopMagnifierTimers(state);

        global.stage.disconnectObject(dockActor);
        forgetAwayReach(dockActor);

        dockActor.disconnectObject(dockActor);

        if (isActorAlive(dockActor.boxActor)) {
            dockActor.boxActor.disconnectObject(dockActor);
        }
        if (isActorAlive(dockActor.bgActor)) {
            dockActor.bgActor.disconnectObject(dockActor);
        }

        // The blur belongs to this tooltip; a new tooltip must not find it.
        if (state.tooltipBlur) {
            if (Perf.enabled) Perf.gauge('tooltip.blurs', -1);
            state.tooltipBlur.destroy();
            state.tooltipBlur = null;
        }

        if (isActorAlive(state.tooltip)) state.tooltip.destroy();
        state.tooltip = null;
        state.tooltipBg = null;
        state.tooltipBox = null;

        if (state.peekManager) {
            state.peekManager.destroy();
            state.peekManager = null;
        }
    }
}