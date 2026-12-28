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


import Clutter from 'gi://Clutter';

import { isActorAlive } from '../../core/Utils.js';
import { FrameTicker } from '../../core/FrameTicker.js';
import { applyRealtimeFrame } from './MagnifierFrameEngine.js';
import { getDockButtons, isPointerWithinDockBounds } from './MagnifierMath.js';
import { dockState } from '../../core/DockState.js';


const RESET_DURATION_MS = 200;

export function stopDragLoop(dockActor) {
    const state = dockState(dockActor);
    if (dockActor && state.dragTicker) {
        state.dragTicker.destroy();
        state.dragTicker = null;
    }
}

export function startDragLoop(dockActor, isVertical, settings) {
    const state = dockState(dockActor);
    stopDragLoop(dockActor);
    let dragWasOutside = false;

    const loopTick = () => {
        if (!isActorAlive(dockActor) || !state.isDragging) return false;

        const [cx, cy] = global.get_pointer();
        const isInsideDock = isPointerWithinDockBounds(dockActor, cx, cy, isVertical, settings);

        if (!isInsideDock) {
            if (!dragWasOutside) {
                getDockButtons(dockActor).forEach(btn => {
                    btn.ease({
                        scale_x: 1.0,
                        scale_y: 1.0,
                        translation_x: 0,
                        translation_y: 0,
                        duration: RESET_DURATION_MS,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    });
                });
                if (dockActor.bgActor && !state.isFullWidth) {
                    const baseX = dockActor.bgActor._baseX !== undefined ? dockActor.bgActor._baseX : dockActor.bgActor.x;
                    const baseY = dockActor.bgActor._baseY !== undefined ? dockActor.bgActor._baseY : dockActor.bgActor.y;
                    const baseW = dockActor.bgActor._baseW || dockActor.bgActor.width;
                    const baseH = dockActor.bgActor._baseH || dockActor.bgActor.height;
                    dockActor.bgActor.ease({
                        x: baseX,
                        y: baseY,
                        width: baseW,
                        height: baseH,
                        duration: RESET_DURATION_MS,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    });
                }
                dragWasOutside = true;
            }
            return true;
        }

        if (dragWasOutside) {
            state.fixedSlots = null;
            dragWasOutside = false;
        }

        applyRealtimeFrame(dockActor, cx, cy, isVertical, settings, Date.now());
        return true;
    };

    state.dragTicker = new FrameTicker(dockActor, loopTick);
    state.dragTicker.start();
}