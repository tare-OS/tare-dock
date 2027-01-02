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


import { isActorAlive } from '../../core/ActorState.js';
import { Settings } from '../../core/SettingsManager.js';
import { isDynamicPanelLayout, isPanelOrFullWidth } from '../../core/LayoutMode.js';
import { dockState } from '../../core/DockState.js';


const CORRIDOR_BOX_PAD = 15;
const CORRIDOR_CLUSTER_PAD = 4;
const BUTTON_STYLE_CLASSES = ['dock-app-button', 'dock-module', 'trash-module', 'clock-module', 'dock-separator', 'dhruva-music-pill'];
const STATIC_STYLE_CLASSES = ['dock-separator', 'clock-module', 'dock-drag-handle', 'dhruva-music-pill'];
const UNBOUNDED_STYLE_CLASSES = ['clock-module', 'dock-drag-handle', 'dhruva-music-pill'];

// The dock's children share a few style class strings, so each string is searched once.
const styleTraits = new Map();

export function getStyleTraits(styleClass) {
    const key = styleClass || '';
    let traits = styleTraits.get(key);
    if (!traits) {
        const matches = names => names.some(name => key.includes(name));
        traits = {
            isButton: matches(BUTTON_STYLE_CLASSES),
            isStatic: matches(STATIC_STYLE_CLASSES),
            isClock: key.includes('clock-module'),
            isPanelBox: key.includes('dhruva-hybrid-panel-box'),
            // Items that the background does not have to grow around while icons zoom.
            isUnbounded: matches(UNBOUNDED_STYLE_CLASSES),
        };
        styleTraits.set(key, traits);
    }
    return traits;
}

function readStyleClass(actor) {
    return actor.get_style_class_name ? actor.get_style_class_name() : actor.style_class;
}

// Size to load an icon's zoomed copy at: twice its largest on-screen size, because a copy loaded
// at just the on-screen size looks soft while it zooms. GNOME Shell keeps every copy for the whole
// session, so doubling stops at this cap. Icons that zoom past the cap load at their peak size.
const ZOOM_TEXTURE_CAP = 256;

export function getZoomTextureSize(iconSize, maxZoom) {
    const peakSize = Math.ceil(iconSize * maxZoom);
    return Math.max(peakSize, Math.min(Math.ceil(iconSize * maxZoom * 2.0), ZOOM_TEXTURE_CAP));
}

export function easeOutCirc(t) {
    return Math.sqrt(1 - Math.pow(t - 1, 2));
}

// Given an array, traitsOut receives the style traits of each returned button.
export function getDockButtons(dockActor, traitsOut = null) {
    if (!isActorAlive(dockActor)) return [];

    const box = dockActor.boxActor || dockActor;
    if (!isActorAlive(box)) return [];

    const buttons = [];
    const add = (actor, traits) => {
        buttons.push(actor);
        if (traitsOut) traitsOut.push(traits);
    };

    box.get_children().forEach(c => {
        if (!isActorAlive(c) || !c.visible) return;
        const traits = getStyleTraits(readStyleClass(c));
        if (traits.isButton || c._isFolder || c._isGridBtn || c._isMusicPill || c._delegate) add(c, traits);
    });

    if (Settings.hybridPanelMode) return buttons;

    if (dockActor.extractedClock && isActorAlive(dockActor.extractedClock) && dockActor.extractedClock.get_parent() === dockActor) {
        add(dockActor.extractedClock, getStyleTraits(readStyleClass(dockActor.extractedClock)));
    }
    if (dockActor.extractedDesktop && isActorAlive(dockActor.extractedDesktop) && dockActor.extractedDesktop.get_parent() === dockActor) {
        add(dockActor.extractedDesktop, getStyleTraits(readStyleClass(dockActor.extractedDesktop)));
    }

    return buttons;
}

// traits is for a caller that already has the actor's style traits.
export function isStaticItem(actor, traits = null) {
    if (actor._isOverflowBtn) return false;
    if (actor._isStatic) return true;
    return (traits || getStyleTraits(readStyleClass(actor))).isStatic;
}

export function axisSpan(actor, isVertical) {
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return isVertical ? [y, y + h] : [x, x + w];
}

function isVerticalDockPosition(dockUI) {
    return dockUI.dockPosition === 'LEFT' || dockUI.dockPosition === 'RIGHT';
}

export function getPanelSideActors(dockActor) {
    const dockUI = dockActor._dockUI;
    if (!Settings.hybridPanelMode || !dockUI || !dockUI.panelIntegrator) return { start: [], end: [] };

    const integrator = dockUI.panelIntegrator;
    return {
        start: [integrator.leftContainer].filter(actor => isActorAlive(actor)),
        end: [integrator.container, dockUI.extractedDesktop, dockUI.panelSeparator].filter(actor => isActorAlive(actor)),
    };
}

export function isPointerOnPanelItems(dockActor, px, py) {
    const { start, end } = getPanelSideActors(dockActor);
    return [...start, ...end].some(actor => {
        if (!actor.visible || !actor.reactive) return false;
        const [x, y] = actor.get_transformed_position();
        const [w, h] = actor.get_transformed_size();
        return px >= x && px <= x + w && py >= y && py <= y + h;
    });
}

export function isPointerInIconCorridor(dockActor, px, py, isVertical) {
    if (isPointerOnPanelItems(dockActor, px, py)) return false;
    if (!isPanelOrFullWidth() || !isActorAlive(dockActor.boxActor)) return true;

    const [boxStart, boxEnd] = axisSpan(dockActor.boxActor, isVertical);
    let start = boxStart - CORRIDOR_BOX_PAD;
    let end = boxEnd + CORRIDOR_BOX_PAD;

    for (const child of dockActor.boxActor.get_children()) {
        if (!isActorAlive(child) || !child.visible) continue;
        const [childStart, childEnd] = axisSpan(child, isVertical);
        start = Math.min(start, childStart - CORRIDOR_CLUSTER_PAD);
        end = Math.max(end, childEnd + CORRIDOR_CLUSTER_PAD);
    }

    const pointer = isVertical ? py : px;
    return pointer >= start && pointer <= end;
}

export function syncPanelSidesToBackground(dockActor) {
    const { start, end } = getPanelSideActors(dockActor);
    if (start.length === 0 && end.length === 0) return;

    const bg = dockActor.bgActor;
    const isVertical = isVerticalDockPosition(dockActor._dockUI);
    const axis = isVertical ? 'translation_y' : 'translation_x';
    let startMove = 0;
    let endMove = 0;

    if (isDynamicPanelLayout() && isActorAlive(bg) && bg._baseW !== undefined) {
        const base = isVertical ? bg._baseY : bg._baseX;
        const baseSize = isVertical ? bg._baseH : bg._baseW;
        const pos = isVertical ? bg.y : bg.x;
        const size = isVertical ? bg.height : bg.width;
        startMove = base - pos;
        endMove = (pos + size) - (base + baseSize);
    }

    start.forEach(actor => {
        actor[axis] = -startMove;
    });
    end.forEach(actor => {
        actor[axis] = endMove;
    });
}

// Clutter answers x and y from an icon's place in the layout only while that place is up to
// date. An icon that waits for a layout pass, as one does when its sharper picture arrives,
// answers 0, which is the start of the dock. Its last place is where it still is on screen.
function restPosition(b, isVertical) {
    if (b.has_allocation()) return isVertical ? b.y : b.x;
    return isVertical ? b.allocation.y1 : b.allocation.x1;
}

function centerOf(b, isVertical, boxX, boxY) {
    const position = restPosition(b, isVertical);
    return isVertical ? (position + boxY) + b.height / 2 : (position + boxX) + b.width / 2;
}

export function getFixedSlots(dockActor, isVertical, btns) {
    const state = dockState(dockActor);
    const cached = dockActor ? state.fixedSlots : null;
    const boxX = dockActor.boxActor ? dockActor.boxActor.x : 0;
    const boxY = dockActor.boxActor ? dockActor.boxActor.y : 0;

    if (cached && cached.count === btns.length) {
        let sameButtons = true;
        for (let i = 0; i < btns.length; i++) {
            if (cached.buttons[i] !== btns[i]) {
                sameButtons = false;
                break;
            }

            const b = btns[i];
            const livePos = centerOf(b, isVertical, boxX, boxY);
            if (Math.abs(livePos - cached.centersByBtn[i]) > 2) {
                sameButtons = false;
                break;
            }
        }
        if (sameButtons) return cached;
    }

    const centersByBtn = btns.map(b => centerOf(b, isVertical, boxX, boxY));

    const ordered = centersByBtn
        .map((center, btnIndex) => ({ center, btnIndex }))
        .sort((a, b) => (a.center - b.center) || (a.btnIndex - b.btnIndex));

    const orderToBtn = ordered.map(item => item.btnIndex);
    const orderedSlots = ordered.map(item => item.center);
    const btnToOrder = new Array(btns.length);

    for (let orderIndex = 0; orderIndex < orderToBtn.length; orderIndex++) {
        btnToOrder[orderToBtn[orderIndex]] = orderIndex;
    }

    const model = {
        count: btns.length,
        buttons: btns.slice(),
        centersByBtn,
        orderedSlots,
        orderToBtn,
        btnToOrder,
    };

    if (dockActor) {
        state.fixedSlots = model;
    }
    return model;
}

/**
 * Whether every icon has a place to be zoomed from. One that was just shown has none until the
 * next layout pass: Clutter then answers infinity, which the slots keep as the last in the row.
 */
export function hasEveryPlace(slots) {
    return Number.isFinite(slots.orderedSlots[slots.count - 1]);
}

// How long a remembered reach is trusted. Short, so that a dock that moved for a reason nobody
// told the magnifier about is looked at again within a quarter of a second.
export const AWAY_REACH_TTL_MS = 250;

// The rectangle in which the pointer counts as being on the dock: the dock and its background,
// and a little more on every side, most of it toward the screen edge.
export function getDockReachRect(dockActor, isVertical, settings) {
    const isPanelOrFull = isPanelOrFullWidth();

    let boundsLeft, boundsRight, boundsTop, boundsBottom;

    if (isPanelOrFull && dockActor.boxActor && isActorAlive(dockActor.boxActor)) {
        const [bx, by] = dockActor.boxActor.get_transformed_position();
        const [bw, bh] = dockActor.boxActor.get_transformed_size();
        const iconSize = Settings.iconSize || 48;
        const extraReach = iconSize * Math.max(1, Settings.hoverZoomRadius ?? 3.0);

        boundsLeft = isVertical ? bx : bx - extraReach;
        boundsRight = isVertical ? bx + bw : bx + bw + extraReach;
        boundsTop = isVertical ? by - extraReach : by;
        boundsBottom = isVertical ? by + bh + extraReach : by + bh;
    } else {
        const [dx, dy] = dockActor.get_transformed_position();
        const [dw, dh] = dockActor.get_transformed_size();

        boundsLeft = dx;
        boundsRight = dx + dw;
        boundsTop = dy;
        boundsBottom = dy + dh;

        if (dockActor.bgActor) {
            const [bx, by] = dockActor.bgActor.get_transformed_position();
            const [bw, bh] = dockActor.bgActor.get_transformed_size();
            boundsLeft = Math.min(boundsLeft, bx);
            boundsRight = Math.max(boundsRight, bx + bw);
            boundsTop = Math.min(boundsTop, by);
            boundsBottom = Math.max(boundsBottom, by + bh);
        }
    }

    const pos = settings ? (Settings.dockPosition || 'BOTTOM') : 'BOTTOM';

    const padLateral = 18;
    const padScreenEdge = 25;
    const padWindowEdge = 6;

    let padLeft = padLateral;
    let padRight = padLateral;
    let padTop = padLateral;
    let padBottom = padLateral;

    if (pos === 'BOTTOM') {
        padTop = padWindowEdge;
        padBottom = padScreenEdge;
    } else if (pos === 'TOP') {
        padTop = padScreenEdge;
        padBottom = padWindowEdge;
    } else if (pos === 'LEFT') {
        padLeft = padScreenEdge;
        padRight = padWindowEdge;
    } else if (pos === 'RIGHT') {
        padLeft = padWindowEdge;
        padRight = padScreenEdge;
    }

    return {
        left: boundsLeft - padLeft,
        right: boundsRight + padRight,
        top: boundsTop - padTop,
        bottom: boundsBottom + padBottom,
    };
}

export function isInsideReach(reach, px, py) {
    return px >= reach.left && px <= reach.right && py >= reach.top && py <= reach.bottom;
}

export function isPointerWithinDockBounds(dockActor, px, py, isVertical, settings) {
    return isInsideReach(getDockReachRect(dockActor, isVertical, settings), px, py);
}

// Pointer motion anywhere on the screen reaches the magnifier. While the pointer stays away from
// the dock, the reach found last is remembered, so most of that motion costs a comparison and
// asks the dock nothing.
export function rememberAwayReach(dockActor, reach, nowMs) {
    const state = dockState(dockActor);
    state.awayReach = reach;
    state.awayReachAt = nowMs;
}

export function forgetAwayReach(dockActor) {
    const state = dockState(dockActor);
    state.awayReach = null;
}

export function isPointerKnownAway(dockActor, px, py, nowMs) {
    const state = dockState(dockActor);
    const reach = state.awayReach;
    if (!reach) return false;

    const age = nowMs - state.awayReachAt;
    if (age < 0 || age > AWAY_REACH_TTL_MS) return false;

    return !isInsideReach(reach, px, py);
}