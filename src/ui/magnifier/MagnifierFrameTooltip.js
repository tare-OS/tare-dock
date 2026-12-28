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


// The preview that a zoom frame shows over the icon under the pointer: which icon that is,
// when the preview may appear, and where it goes.

import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';

import { isActorAlive } from '../../core/Utils.js';
import PeekManager from '../../core/PeekManager.js';
import { Settings } from '../../core/SettingsManager.js';
import { TimeoutTracker } from '../../core/TimeoutTracker.js';
import { createTooltipActor, populateTooltipContent, resumeTooltipTracking } from './MagnifierTooltipRenderer.js';
import { TOOLTIP_GAP, clearTooltipDelay, hideTooltip, isInsideTooltip, isPointerInDockTooltipBridge } from './MagnifierTooltip.js';
import { dockState } from '../../core/DockState.js';


const TOOLTIP_DELAY_MS = 600;
const MIN_ARROW_PADDING = 18;
const HOVER_EDGE_PX = 8;

function updateArrowCenter(bg, value) {
    const rounded = Math.round(value);
    if (bg._arrowCenter === rounded) return;
    bg._arrowCenter = rounded;
    bg.queue_repaint();
}

/**
 * Shows, moves or hides the preview for the pointer at cx, cy. Runs at the end of every zoom
 * frame that reaches the icons, after they have their places for this frame.
 *
 * refreshFrame is the frame function itself: the preview appears a moment after the pointer
 * settles on an icon, and one more frame then places it.
 */
export function updateFrameTooltip(dockActor, btns, cx, cy, isVertical, settings, refreshFrame) {
    const state = dockState(dockActor);
    let closestIndex = -1;
    let minDiff = Infinity;
    let tbx = 0;
    let tby = 0;
    let tbw = 0;
    let tbh = 0;
    for (let i = 0; i < btns.length; i++) {
        const btn = btns[i];
        if (!btn.visible) continue;
        const bPos = btn.get_transformed_position();
        const bSz = btn.get_transformed_size();
        const bx = bPos[0];
        const by = bPos[1];
        const bw = bSz[0];
        const bh = bSz[1];
        if (bw <= 0 || bh <= 0) continue;

        const btnCenter = isVertical ? (by + bh / 2) : (bx + bw / 2);
        const mousePos = isVertical ? cy : cx;
        const diff = Math.abs(mousePos - btnCenter);
        if (diff < minDiff) {
            minDiff = diff;
            closestIndex = i;
            tbx = bx;
            tby = by;
            tbw = bw;
            tbh = bh;
        }
    }

    let isHovering = false;
    if (closestIndex !== -1) {
        const reach = (isVertical ? tbh : tbw) / 2 + HOVER_EDGE_PX;

        let isOverIcon;
        switch (Settings.dockPosition || 'BOTTOM') {
            case 'TOP': isOverIcon = cy <= tby + tbh + HOVER_EDGE_PX; break;
            case 'LEFT': isOverIcon = cx <= tbx + tbw + HOVER_EDGE_PX; break;
            case 'RIGHT': isOverIcon = cx >= tbx - HOVER_EDGE_PX; break;
            default: isOverIcon = cy >= tby - HOVER_EDGE_PX; break;
        }
        isHovering = minDiff <= reach && isOverIcon;
    }

    if (isHovering) {
        const btn = btns[closestIndex];
        let appName = '';

        if (btn._delegate && btn._delegate.isFolder) appName = btn._delegate.folderData.name;
        else if (btn._delegate && btn._delegate.app) appName = btn._delegate.app.get_name();
        else if (btn.get_child && btn.get_child() && btn.get_child().has_style_class_name && btn.get_child().has_style_class_name('dock-grid-icon')) appName = _('Applications');

        if (appName) {
            if (state.tooltipHoveredIndex !== closestIndex) {
                clearTooltipDelay(dockActor);
                if (state.tooltip) {
                    state.tooltip.remove_all_transitions();
                    state.tooltip.opacity = 0;
                    state.tooltip.hide();
                }
                state.tooltipHoveredIndex = closestIndex;
                state.tooltipAppId = null;

                if (state.tooltipDelayId && state.timers) {
                    state.timers.remove(state.tooltipDelayId);
                }

                const showTooltip = () => {
                    state.tooltipDelayId = null;
                    state.tooltipReady = true;
                    const ptrCoords = global.get_pointer();
                    const pcx = ptrCoords[0];
                    const pcy = ptrCoords[1];
                    refreshFrame(dockActor, pcx, pcy, isVertical, settings, Date.now());
                    return GLib.SOURCE_REMOVE;
                };

                if (!state.timers) state.timers = new TimeoutTracker();
                state.tooltipDelayId = state.timers.addTimeout(GLib.PRIORITY_DEFAULT, TOOLTIP_DELAY_MS, showTooltip);
            }

            if (!state.tooltip) {
                const tooltipActors = createTooltipActor(dockActor, settings);
                state.tooltip = tooltipActors.tooltip;
                state.tooltipBg = tooltipActors.tooltipBg;
                state.tooltipBox = tooltipActors.tooltipBox;

                Main.layoutManager.uiGroup.add_child(state.tooltip);
            }

            if (!state.peekManager && dockActor._dockUI) {
                state.peekManager = new PeekManager(dockActor._dockUI, Main.layoutManager.uiGroup);
            }

            const delegate = btn._delegate || {};
            let appId;
            if (delegate.app) {
                appId = delegate.app.get_id ? delegate.app.get_id() : delegate.app.get_name();
            } else if (delegate.isFolder) {
                appId = delegate.folderData.id;
            } else {
                appId = appName;
            }

            if (state.tooltipReady && state.tooltipAppId !== appId) {
                state.tooltipAppId = appId;
                populateTooltipContent(dockActor, btn, appName, settings);
            }

            if (!isActorAlive(btn) || !isActorAlive(state.tooltip) || !isActorAlive(state.tooltipBox)) {
                return;
            }

            if (state.tooltipReady && (!state.tooltip.visible || state.tooltip.opacity === 0)) {
                state.tooltipBox.queue_relayout();
                const twPref = state.tooltipBox.get_preferred_width(-1);
                const thPref = state.tooltipBox.get_preferred_height(-1);
                let tw = twPref[1] || 0;
                let th = thPref[1] || 0;

                if (tw < 48 || th < 28) {
                    tw = state.lastTooltipW || Math.max(120, Settings.iconSize * 2);
                    th = state.lastTooltipH || 56;
                }
                state.lastTooltipW = tw;
                state.lastTooltipH = th;

                const btnPos = btn.get_transformed_position();
                const bx = btnPos[0];
                const by = btnPos[1];
                const btnSize = btn.get_transformed_size();
                const bw = btnSize[0];
                const bh = btnSize[1];

                let tx = 0;
                let ty = 0;
                const gap = TOOLTIP_GAP;
                const iconCenterX = bx + bw / 2;
                const iconCenterY = by + bh / 2;

                const currentDockPos = Settings.dockPosition || 'BOTTOM';
                if (currentDockPos === 'BOTTOM') {
                    tx = iconCenterX - tw / 2;
                    ty = by - th - gap;
                    state.tooltip.set_pivot_point(0.5, 1.0);
                } else if (currentDockPos === 'TOP') {
                    tx = iconCenterX - tw / 2;
                    ty = by + bh + gap;
                    state.tooltip.set_pivot_point(0.5, 0.0);
                } else if (currentDockPos === 'LEFT') {
                    tx = bx + bw + gap;
                    ty = iconCenterY - th / 2;
                    state.tooltip.set_pivot_point(0.0, 0.5);
                } else if (currentDockPos === 'RIGHT') {
                    tx = bx - tw - gap;
                    ty = iconCenterY - th / 2;
                    state.tooltip.set_pivot_point(1.0, 0.5);
                }

                if (tx < 10) tx = 10;
                if (tx + tw > global.stage.width - 10) tx = global.stage.width - tw - 10;
                if (ty < 10) ty = 10;
                if (ty + th > global.stage.height - 10) ty = global.stage.height - th - 10;

                if (isActorAlive(state.tooltipBg)) {
                    if (currentDockPos === 'BOTTOM' || currentDockPos === 'TOP') {
                        state.tooltipBg._arrowCenter = Math.max(MIN_ARROW_PADDING, Math.min(iconCenterX - tx, tw - MIN_ARROW_PADDING));
                    } else {
                        state.tooltipBg._arrowCenter = Math.max(MIN_ARROW_PADDING, Math.min(iconCenterY - ty, th - MIN_ARROW_PADDING));
                    }
                    state.tooltipBg.queue_repaint();
                }

                state.tooltip.set_size(tw, th);
                state.tooltip.set_position(tx, ty);
                state.tooltip.show();

                const parent = state.tooltip.get_parent();
                if (parent && dockActor._dockUI && dockActor._dockUI.actor) {
                    const sibling = dockActor._dockUI.actor;
                    if (sibling && sibling.get_parent && sibling.get_parent() === parent) {
                        parent.set_child_below_sibling(state.tooltip, sibling);
                    }
                }

                state.tooltip.remove_all_transitions();
                state.tooltip.ease({
                    opacity: 255,
                    duration: 220,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD
                });
                resumeTooltipTracking(dockActor);
            } else if (state.tooltipReady && state.tooltip.visible && isActorAlive(state.tooltipBg)) {
                const btnPos = btn.get_transformed_position();
                const bx = btnPos[0];
                const by = btnPos[1];
                const btnSize = btn.get_transformed_size();
                const bw = btnSize[0];
                const bh = btnSize[1];
                const tipPos = state.tooltip.get_transformed_position();
                const tx = tipPos[0];
                const ty = tipPos[1];
                const tipSize = state.tooltip.get_transformed_size();
                const tw = tipSize[0];
                const th = tipSize[1];
                const currentDockPos = Settings.dockPosition || 'BOTTOM';

                if (tw > 0 && th > 0) {
                    if (currentDockPos === 'BOTTOM' || currentDockPos === 'TOP') {
                        const iconCenterX = bx + bw / 2;
                        updateArrowCenter(state.tooltipBg, Math.max(MIN_ARROW_PADDING, Math.min(iconCenterX - tx, tw - MIN_ARROW_PADDING)));
                    } else {
                        const iconCenterY = by + bh / 2;
                        updateArrowCenter(state.tooltipBg, Math.max(MIN_ARROW_PADDING, Math.min(iconCenterY - ty, th - MIN_ARROW_PADDING)));
                    }
                }
                resumeTooltipTracking(dockActor);
            }
        }
    } else {
        const keepTooltipAlive = isInsideTooltip(dockActor, cx, cy, 0) || isPointerInDockTooltipBridge(dockActor, cx, cy, settings);
        if (!keepTooltipAlive) hideTooltip(dockActor);
    }
}
