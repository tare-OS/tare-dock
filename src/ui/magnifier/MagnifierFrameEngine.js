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


// One frame of the hover zoom, from the pointer to the screen, in three steps:
//
//   read      this file asks the dock what the scene needs to know;
//   compute   MagnifierScene.js works out where every icon should be, from numbers alone;
//   write     MagnifierSceneWriter.js moves the icons and the background there.
//
// MagnifierFrameTooltip.js then shows the preview for the icon under the pointer.

import { isActorAlive } from '../../core/Utils.js';
import { Settings } from '../../core/SettingsManager.js';
import { FrameTicker } from '../../core/FrameTicker.js';
import { resetMagnification } from './MagnifierReset.js';
import { writeScene } from './MagnifierSceneWriter.js';
import { updateFrameTooltip } from './MagnifierFrameTooltip.js';
import { isContextMenuOpen, isStartMenuOpen } from './MagnifierState.js';
import { isDynamicPanelLayout, isFullBarLayout } from '../../core/LayoutMode.js';
import { getDockButtons, getFixedSlots, hasEveryPlace, isStaticItem, axisSpan, getPanelSideActors } from './MagnifierMath.js';
import { hideTooltip, isInsideTooltip, isPointerInDockTooltipBridge } from './MagnifierTooltip.js';
import { STAGE_EDGE_MARGIN, zoomFromSettings, clusterEnvelopeAt, panelRoom, createSceneBuffers, computeScene } from './MagnifierScene.js';
import { Perf } from '../../core/Perf.js';
import { dockState } from '../../core/DockState.js';


const PANEL_CORRIDOR_GAP = 8;

function getLateralLimits(dockActor, isVertical) {
    let start = STAGE_EDGE_MARGIN;
    let end = (isVertical ? global.stage.height : global.stage.width) - STAGE_EDGE_MARGIN;

    if (Settings.hybridPanelMode) {
        const sides = getPanelSideActors(dockActor);
        sides.start.forEach(actor => {
            if (actor.visible) start = Math.max(start, axisSpan(actor, isVertical)[1] + PANEL_CORRIDOR_GAP);
        });
        sides.end.forEach(actor => {
            if (actor.visible && actor.reactive) end = Math.min(end, axisSpan(actor, isVertical)[0] - PANEL_CORRIDOR_GAP);
        });
        return { start, end };
    }

    const desktop = dockActor._dockUI ? dockActor._dockUI.extractedDesktop : null;
    if (!isVertical && isActorAlive(desktop) && desktop.visible) {
        const deskX = desktop.x;
        if (deskX > 0 && (deskX - 24) < end) end = deskX - 24;
    }
    return { start, end };
}

/** The screen limits the zoomed icons must stay between, with the scale that turns them into the dock's own pixels. */
function readRowLimits(dockActor, isVertical) {
    const limits = getLateralLimits(dockActor, isVertical);
    limits.dockScale = (isVertical ? dockActor.scale_y : dockActor.scale_x) || 1.0;
    return limits;
}

/** The room a panel's background may grow into on its monitor, or null when that cannot be told yet. */
function readPanelRoom(dockActor, isVertical, origin) {
    const bg = dockActor.bgActor;
    const dockUI = dockActor._dockUI;
    if (!isActorAlive(bg) || bg._baseW === undefined || !dockUI) return null;

    const monitorResult = dockUI.monitorManager.getCurrentMonitor();
    if (!monitorResult || !monitorResult.monitor) return null;

    const monitor = monitorResult.monitor;
    const dockScale = (isVertical ? dockActor.scale_y : dockActor.scale_x) || 1.0;
    const monStart = isVertical ? monitor.y : monitor.x;
    const monEnd = monStart + (isVertical ? monitor.height : monitor.width);
    return panelRoom(origin, isVertical ? bg._baseY : bg._baseX, isVertical ? bg._baseH : bg._baseW, dockScale, monStart, monEnd);
}

function isPointerOnMusicPill(dockActor, cx, cy) {
    const pill = (dockActor._dockUI && dockActor._dockUI.musicPill) ? dockActor._dockUI.musicPill : null;
    if (!pill || !isActorAlive(pill) || !pill.visible) return false;

    const pillPos = pill.get_transformed_position();
    const px = pillPos[0];
    const py = pillPos[1];
    const pillSize = pill.get_transformed_size();
    const pw = pillSize[0];
    const ph = pillSize[1];

    return (cx >= px && cx <= px + pw && cy >= py && cy <= py + ph) || Boolean(pill.hover || pill._isHovered);
}

/** Follows the pointer's speed, which the jelly style leans with. Returns the time since the frame before, kept between 8 and 60 ms. */
function trackPointer(dockActor, cx, cy, tFrame) {
    const state = dockState(dockActor);
    if (!state.pointerState) {
        state.pointerState = { x: cx, y: cy, t: tFrame, smoothVx: 0, smoothVy: 0 };
    }
    const ps = state.pointerState;
    const dt = Math.max(8, Math.min(60, tFrame - ps.t));
    const instVx = (cx - ps.x) / dt;
    const instVy = (cy - ps.y) / dt;

    ps.smoothVx += (instVx - ps.smoothVx) * 0.40;
    ps.smoothVy += (instVy - ps.smoothVy) * 0.40;
    ps.x = cx;
    ps.y = cy;
    ps.t = tFrame;
    return dt;
}

/**
 * Fills in what the scene needs to know about each button.
 * getDockButtons() has already checked that every button is alive.
 */
function readButtons(buffers, btns, traits, isVertical) {
    for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        buffers.isStatic[i] = isStaticItem(b, traits[i]);
        buffers.sizes[i] = isVertical ? b.height : b.width;
        buffers.isUnbounded[i] = Boolean(b._isMusicPill || traits[i].isUnbounded);
        buffers.isPanelBox[i] = Boolean(b._isPanelBox || traits[i].isPanelBox);
        buffers.flipOffsets[i] = b._flipOffset;
        buffers.flipStarts[i] = b._flipStartTime;
        buffers.gapOffsets[i] = b._gapOffset;
        buffers.gapTargets[i] = b._gapTarget;
    }
}

function isPointerOnClock(btns, traits, cx, cy, isVertical) {
    const pointerAxis = isVertical ? cy : cx;
    for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (!traits[i].isClock || !b.visible) continue;
        const [spanStart, spanEnd] = axisSpan(b, isVertical);
        if (pointerAxis >= spanStart && pointerAxis <= spanEnd) return true;
    }
    return false;
}

/** Whether an icon is still visibly away from rest, so that the zoom has to carry on until it is back. */
function isAnyButtonZoomed(btns) {
    for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (!isActorAlive(b)) continue;
        const sx = b.scale_x || 1.0;
        const sy = b.scale_y || 1.0;
        const tx = b.translation_x || 0;
        const ty = b.translation_y || 0;
        const rz = b.rotation_angle_z || 0;
        if (Math.abs(sx - 1.0) > 0.003 || Math.abs(sy - 1.0) > 0.003 ||
            Math.abs(tx) > 0.5 || Math.abs(ty) > 0.5 || Math.abs(rz) > 0.2) {
            return true;
        }
    }
    return false;
}

function onMagnifierTick(dockActor) {
    const state = dockState(dockActor);
    if (!isActorAlive(dockActor) || state.isDragging) return false;

    const fromMotion = state.motionPending;
    state.motionPending = false;
    if (!fromMotion && (!state.needsFrames || state.isResetting)) return false;
    state.needsFrames = false;

    let px = state.motionX;
    let py = state.motionY;
    if (!fromMotion) [px, py] = global.get_pointer();

    applyRealtimeFrame(dockActor, px, py, state.tickVertical, state.tickSettings, Date.now());
    return state.needsFrames || state.motionPending;
}

function ensureMagnifierTicker(dockActor, isVertical, settings) {
    const state = dockState(dockActor);
    state.tickVertical = isVertical;
    state.tickSettings = settings;
    if (!state.ticker) state.ticker = new FrameTicker(dockActor, () => onMagnifierTick(dockActor));
    state.ticker.start();
}

/**
 * For a frame that finds icons without a place, as those are that were just built or shown.
 * They stay as they are, and the zoom goes on in the next frame, once they are laid out.
 */
function waitForLayout(dockActor, isVertical, settings) {
    const state = dockState(dockActor);
    state.needsFrames = !state.isDragging && dockActor.is_mapped();
    if (state.needsFrames) ensureMagnifierTicker(dockActor, isVertical, settings);
}

export function queueMagnifierMotion(dockActor, x, y, isVertical, settings) {
    const state = dockState(dockActor);
    state.motionX = x;
    state.motionY = y;
    state.motionPending = true;
    ensureMagnifierTicker(dockActor, isVertical, settings);
}

/**
 * Forgets when the last frame was. The frame after a pause then starts as the first frame of
 * a hover does, and not with the long step of a frame that came late.
 */
export function restartMagnifierClock(dockActor) {
    dockState(dockActor).pointerState = null;
}

export function cancelMagnifierMotion(dockActor) {
    const state = dockState(dockActor);
    state.motionPending = false;
}

export function hasPendingMagnifierMotion(dockActor) {
    const state = dockState(dockActor);
    return Boolean(state.motionPending);
}

export function applyRealtimeFrame(dockActor, cx, cy, isVertical, settings, now = null) {
    if (!Perf.enabled) {
        _applyRealtimeFrame(dockActor, cx, cy, isVertical, settings, now);
        return;
    }
    const t0 = Perf.begin('zoom.frame');
    try {
        _applyRealtimeFrame(dockActor, cx, cy, isVertical, settings, now);
    } finally {
        Perf.end('zoom.frame', t0);
    }
}

function _applyRealtimeFrame(dockActor, cx, cy, isVertical, settings, now) {
    const state = dockState(dockActor);
    if (!isActorAlive(dockActor) || !dockActor.visible || state.suppressZoom) {
        hideTooltip(dockActor);
        return;
    }

    if (state.flipAnimating) return;

    if (state.structureChanged) {
        state.fixedSlots = null;
        state.buffers = null;
        state.structureChanged = false;
    }

    if (isPointerOnMusicPill(dockActor, cx, cy)) {
        hideTooltip(dockActor);
        if (!state.isResetting) {
            resetMagnification(dockActor, 160, false);
            state.isResetting = true;
        }
        return;
    }

    const traits = [];
    const btns = getDockButtons(dockActor, traits);
    const n = btns.length;
    if (!n || btns[0].width === 0) return;
    if (n > 1 && btns[0].x === btns[n - 1].x && btns[0].y === btns[n - 1].y) {
        waitForLayout(dockActor, isVertical, settings);
        return;
    }

    const isStartMenu = isStartMenuOpen();
    const isMenu = isContextMenuOpen();

    if (isStartMenu || isMenu) {
        hideTooltip(dockActor);
        if (isStartMenu && !state.isExternalDragging) return;
    }

    const zoom = zoomFromSettings(Settings, isStartMenu);

    const dockPosCoords = dockActor.get_transformed_position();
    const dx = dockPosCoords[0];
    const dy = dockPosCoords[1];
    const scaleFactor = isVertical ? dockActor.scale_y : dockActor.scale_x;
    const localCursor = (isVertical ? cy - dy : cx - dx) / scaleFactor;

    const dockThickness = isVertical ? (state.cachedW || dockActor.width || 64) : (state.cachedH || dockActor.height || 64);
    const crossCursor = isVertical ? cx - dx : cy - dy;

    if (crossCursor < -10 || crossCursor > dockThickness + 10) {
        if (isInsideTooltip(dockActor, cx, cy, 0) || isPointerInDockTooltipBridge(dockActor, cx, cy, settings)) return;
        if (!state.isDragging && !isContextMenuOpen() && !state.isResetting) {
            resetMagnification(dockActor, 180, false);
            state.isResetting = true;
        }
        return;
    }

    if (state.isResetting) {
        state.isResetting = false;
    }

    const tFrame = now || Date.now();
    const dt = trackPointer(dockActor, cx, cy, tFrame);

    const slotModel = getFixedSlots(dockActor, isVertical, btns);
    if (!slotModel || !slotModel.orderedSlots || slotModel.orderedSlots.length !== n) return;
    if (!hasEveryPlace(slotModel)) {
        waitForLayout(dockActor, isVertical, settings);
        return;
    }

    let clusterEnvelope = clusterEnvelopeAt(localCursor, slotModel.orderedSlots[0], slotModel.orderedSlots[n - 1], zoom.iconSize);

    if (!state.buffers || state.buffers.count !== n) state.buffers = createSceneBuffers(n);
    const buffers = state.buffers;
    readButtons(buffers, btns, traits, isVertical);

    const pointerOnClock = isPointerOnClock(btns, traits, cx, cy, isVertical);

    if (clusterEnvelope <= 0.001) {
        hideTooltip(dockActor);

        if (!isAnyButtonZoomed(btns)) {
            if (!state.isResetDone) {
                state.isResetDone = true;
                resetMagnification(dockActor, 0, false);
            }
            return;
        }

        clusterEnvelope = 0.0;
    }

    if (state.isResetDone && clusterEnvelope > 0.001) {
        state.isResetDone = false;
        for (let i = 0; i < btns.length; i++) {
            const b = btns[i];
            if (isActorAlive(b)) b.remove_all_transitions();
        }
    }

    // Only a zoom that shows can push the icons off the screen, so only then are the limits asked for.
    const isDynamicPanel = isDynamicPanelLayout();
    const origin = isVertical ? dy : dx;
    const isZoomShown = zoom.enabled && clusterEnvelope > 0.001;

    const frame = {
        isVertical,
        dockPosition: Settings.dockPosition || 'BOTTOM',
        cursor: localCursor,
        previousShift: state.clusterShift || 0,
        envelope: clusterEnvelope,
        pointerOnClock,
        axisVelocity: isVertical ? state.pointerState.smoothVy : state.pointerState.smoothVx,
        dt,
        now: tFrame,
        isDragging: Boolean(state.isDragging),
        gapSpread: state.gapSpread,
        gapSpreadTarget: state.gapSpreadTarget,
        zoom,
        slots: slotModel,
        origin,
        rowLimits: isZoomShown && !isDynamicPanel ? readRowLimits(dockActor, isVertical) : null,
        isDynamicPanel,
        panelRoom: isZoomShown && isDynamicPanel ? readPanelRoom(dockActor, isVertical, origin) : null,
        // Not for the scene: the writer leaves the background of a full bar alone.
        isFullBar: isFullBarLayout(),
    };

    const scene = computeScene(frame, buffers);
    if (!scene) return;

    state.gapSpread = scene.gapSpread;
    state.clusterShift = scene.clusterShift;
    state.isZoomActive = scene.isZoomActive;

    const needsMoreFrames = writeScene(dockActor, btns, frame, buffers, scene);

    state.needsFrames = needsMoreFrames && !state.isResetting && !state.isDragging;
    if (state.needsFrames) ensureMagnifierTicker(dockActor, isVertical, settings);

    if (isStartMenu || isMenu || !Settings.showAppsPreview) {
        hideTooltip(dockActor);
        return;
    }

    updateFrameTooltip(dockActor, btns, cx, cy, isVertical, settings, applyRealtimeFrame);
}
