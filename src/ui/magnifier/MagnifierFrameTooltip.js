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
            if (dockActor._tooltipHoveredIndex !== closestIndex) {
                clearTooltipDelay(dockActor);
                if (dockActor._magTooltip) {
                    dockActor._magTooltip.remove_all_transitions();
                    dockActor._magTooltip.opacity = 0;
                    dockActor._magTooltip.hide();
                }
                dockActor._tooltipHoveredIndex = closestIndex;
                dockActor._magTooltipAppId = null;

                if (dockActor._tooltipDelayId && dockActor._magTimers) {
                    dockActor._magTimers.remove(dockActor._tooltipDelayId);
                }

                const showTooltip = () => {
                    dockActor._tooltipDelayId = null;
                    dockActor._tooltipReady = true;
                    const ptrCoords = global.get_pointer();
                    const pcx = ptrCoords[0];
                    const pcy = ptrCoords[1];
                    refreshFrame(dockActor, pcx, pcy, isVertical, settings, Date.now());
                    return GLib.SOURCE_REMOVE;
                };

                if (!dockActor._magTimers) dockActor._magTimers = new TimeoutTracker();
                dockActor._tooltipDelayId = dockActor._magTimers.addTimeout(GLib.PRIORITY_DEFAULT, TOOLTIP_DELAY_MS, showTooltip);
            }

            if (!dockActor._magTooltip) {
                const tooltipActors = createTooltipActor(dockActor, settings);
                dockActor._magTooltip = tooltipActors.tooltip;
                dockActor._magTooltipBg = tooltipActors.tooltipBg;
                dockActor._magTooltipBox = tooltipActors.tooltipBox;

                Main.layoutManager.uiGroup.add_child(dockActor._magTooltip);
            }

            if (!dockActor._magPeekManager && dockActor._dockUI) {
                dockActor._magPeekManager = new PeekManager(dockActor._dockUI, Main.layoutManager.uiGroup);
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

            if (dockActor._tooltipReady && dockActor._magTooltipAppId !== appId) {
                dockActor._magTooltipAppId = appId;
                populateTooltipContent(dockActor, btn, appName, settings);
            }

            if (!isActorAlive(btn) || !isActorAlive(dockActor._magTooltip) || !isActorAlive(dockActor._magTooltipBox)) {
                return;
            }

            if (dockActor._tooltipReady && (!dockActor._magTooltip.visible || dockActor._magTooltip.opacity === 0)) {
                dockActor._magTooltipBox.queue_relayout();
                const twPref = dockActor._magTooltipBox.get_preferred_width(-1);
                const thPref = dockActor._magTooltipBox.get_preferred_height(-1);
                let tw = twPref[1] || 0;
                let th = thPref[1] || 0;

                if (tw < 48 || th < 28) {
                    tw = dockActor._lastTooltipW || Math.max(120, Settings.iconSize * 2);
                    th = dockActor._lastTooltipH || 56;
                }
                dockActor._lastTooltipW = tw;
                dockActor._lastTooltipH = th;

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
                    dockActor._magTooltip.set_pivot_point(0.5, 1.0);
                } else if (currentDockPos === 'TOP') {
                    tx = iconCenterX - tw / 2;
                    ty = by + bh + gap;
                    dockActor._magTooltip.set_pivot_point(0.5, 0.0);
                } else if (currentDockPos === 'LEFT') {
                    tx = bx + bw + gap;
                    ty = iconCenterY - th / 2;
                    dockActor._magTooltip.set_pivot_point(0.0, 0.5);
                } else if (currentDockPos === 'RIGHT') {
                    tx = bx - tw - gap;
                    ty = iconCenterY - th / 2;
                    dockActor._magTooltip.set_pivot_point(1.0, 0.5);
                }

                if (tx < 10) tx = 10;
                if (tx + tw > global.stage.width - 10) tx = global.stage.width - tw - 10;
                if (ty < 10) ty = 10;
                if (ty + th > global.stage.height - 10) ty = global.stage.height - th - 10;

                if (isActorAlive(dockActor._magTooltipBg)) {
                    if (currentDockPos === 'BOTTOM' || currentDockPos === 'TOP') {
                        dockActor._magTooltipBg._arrowCenter = Math.max(MIN_ARROW_PADDING, Math.min(iconCenterX - tx, tw - MIN_ARROW_PADDING));
                    } else {
                        dockActor._magTooltipBg._arrowCenter = Math.max(MIN_ARROW_PADDING, Math.min(iconCenterY - ty, th - MIN_ARROW_PADDING));
                    }
                    dockActor._magTooltipBg.queue_repaint();
                }

                dockActor._magTooltip.set_size(tw, th);
                dockActor._magTooltip.set_position(tx, ty);
                dockActor._magTooltip.show();

                const parent = dockActor._magTooltip.get_parent();
                if (parent && dockActor._dockUI && dockActor._dockUI.actor) {
                    const sibling = dockActor._dockUI.actor;
                    if (sibling && sibling.get_parent && sibling.get_parent() === parent) {
                        parent.set_child_below_sibling(dockActor._magTooltip, sibling);
                    }
                }

                dockActor._magTooltip.remove_all_transitions();
                dockActor._magTooltip.ease({
                    opacity: 255,
                    duration: 220,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD
                });
                resumeTooltipTracking(dockActor);
            } else if (dockActor._tooltipReady && dockActor._magTooltip.visible && isActorAlive(dockActor._magTooltipBg)) {
                const btnPos = btn.get_transformed_position();
                const bx = btnPos[0];
                const by = btnPos[1];
                const btnSize = btn.get_transformed_size();
                const bw = btnSize[0];
                const bh = btnSize[1];
                const tipPos = dockActor._magTooltip.get_transformed_position();
                const tx = tipPos[0];
                const ty = tipPos[1];
                const tipSize = dockActor._magTooltip.get_transformed_size();
                const tw = tipSize[0];
                const th = tipSize[1];
                const currentDockPos = Settings.dockPosition || 'BOTTOM';

                if (tw > 0 && th > 0) {
                    if (currentDockPos === 'BOTTOM' || currentDockPos === 'TOP') {
                        const iconCenterX = bx + bw / 2;
                        updateArrowCenter(dockActor._magTooltipBg, Math.max(MIN_ARROW_PADDING, Math.min(iconCenterX - tx, tw - MIN_ARROW_PADDING)));
                    } else {
                        const iconCenterY = by + bh / 2;
                        updateArrowCenter(dockActor._magTooltipBg, Math.max(MIN_ARROW_PADDING, Math.min(iconCenterY - ty, th - MIN_ARROW_PADDING)));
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
