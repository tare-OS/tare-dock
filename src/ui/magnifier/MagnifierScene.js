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


// Where every icon should be for one frame of the hover zoom, worked out from numbers alone.
//
// The frame engine (MagnifierFrameEngine.js) reads the dock and hands over what it found;
// the scene writer (MagnifierSceneWriter.js) puts the answer on the screen. Nothing in this
// file touches an actor, a setting or the clock, so the tests can check every number it gives.

import { easeOutCirc } from './MagnifierMath.js';

export const STAGE_EDGE_MARGIN = 8;

const FLIP_DURATION = 300;
const GAP_EASE_MS = 70;
const REFERENCE_FRAME_MS = 1000 / 60;

export function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

/** One step from current toward target. Close enough counts as there, so that an animation ends. */
export function approach(current, target, factor) {
    return Math.abs(target - current) < 0.0015 ? target : current + (target - current) * factor;
}

export function normalizeZoomStyle(style) {
    if (!style || style === 'macos') return 'fluid';
    if (style === 'jelly-hover') return 'jelly';
    return style;
}

/**
 * The zoom settings as computeScene() takes them. settings is the Settings object, or anything
 * with the same names. The start menu holds the icons still while it is open.
 */
export function zoomFromSettings(settings, isStartMenu) {
    const hoverZoom = settings.hoverZoom && !isStartMenu;
    const maxZoom = hoverZoom ? settings.hoverZoomFactor : 1.0;
    const actualMaxZoom = 1.0 + (maxZoom - 1.0) * 2.0;
    const iconSize = settings.iconSize;
    const spread = settings.hoverZoomRadius ?? 3.5;

    return {
        enabled: actualMaxZoom > 1.0,
        max: actualMaxZoom,
        style: normalizeZoomStyle(settings.hoverZoomStyle),
        rise: settings.hoverZoomRise,
        widthPush: settings.hoverZoomWidth,
        iconSize,
        radius: iconSize * Math.max(1, spread),
        // With less than one icon of spread the neighbours stay as they are.
        onlyHovered: spread < 1,
        gapFactor: settings.hoverZoomGapFactor || 2.0,
        smoothness: settings.hoverZoomSmoothness || 0.26,
        dominoTilt: settings.hoverZoomDominoTilt || 14,
        cylinderAngle: settings.hoverZoomCylinderAngle || 32,
        magneticStrength: settings.hoverZoomMagneticStrength || 12,
        jellyStretch: settings.hoverZoomJellyStretch || 0.75,
        jellySquish: settings.hoverZoomJellySquish || 0.50,
        coverflowAngle: settings.hoverZoomCoverflowAngle || 38,
    };
}

/** How large an icon is at a distance from the pointer: 1 + zoomRange under it, 1 from one radius on. */
export function calculateScaleCurve(dist, radius, zoomRange, style) {
    if (dist >= radius) return 1.0;
    const ratio = dist / radius;
    const baseBell = (Math.cos(ratio * Math.PI) + 1) * 0.5;

    if (style === 'domino') {
        return 1.0 + zoomRange * Math.pow(baseBell, 1.25);
    } else if (style === 'cylinder') {
        const arcDepth = Math.sin((1.0 - ratio) * (Math.PI * 0.5));
        return 1.0 + zoomRange * Math.pow(arcDepth, 1.4);
    } else if (style === 'magnetic') {
        return 1.0 + zoomRange * Math.pow(baseBell, 1.6);
    } else if (style === 'jelly') {
        return 1.0 + zoomRange * baseBell;
    } else if (style === 'coverflow') {
        const cfPlateau = 1.0 - smoothstep(0.0, 1.0, Math.pow(ratio, 1.3));
        return 1.0 + zoomRange * cfPlateau;
    }

    return 1.0 + zoomRange * baseBell;
}

/** The place in the row of the icon under the pointer, or of the closest one up to half an icon away. -1 for none. */
function findHovered(cursor, orderedSlots, orderToBtn, buffers, iconSize) {
    let hovered = -1;
    let nearest = iconSize / 2;
    for (let orderIndex = 0; orderIndex < buffers.count; orderIndex++) {
        const btnIndex = orderToBtn[orderIndex];
        if (buffers.isStatic[btnIndex]) continue;
        const distance = Math.abs(cursor - orderedSlots[orderIndex]) - buffers.sizes[btnIndex] / 2;
        if (distance >= nearest) continue;
        nearest = distance;
        hovered = orderIndex;
    }
    return hovered;
}

/** How much of the zoom applies: all of it along the icons, fading to none a little past the first and the last. */
export function clusterEnvelopeAt(cursor, minSlot, maxSlot, iconSize) {
    const edgeBuffer = Math.max(40, iconSize * 0.9);

    let envelope = 1.0;
    if (cursor < minSlot) envelope = Math.max(0.0, 1.0 - ((minSlot - cursor) / edgeBuffer));
    else if (cursor > maxSlot) envelope = Math.max(0.0, 1.0 - ((cursor - maxSlot) / edgeBuffer));

    return envelope * envelope * (3.0 - 2.0 * envelope);
}

/**
 * The free space before and after a panel's background on its monitor, in the dock's own pixels.
 * origin is where the dock starts on the screen; base and baseSize are the background inside the dock.
 */
export function panelRoom(origin, base, baseSize, dockScale, monitorStart, monitorEnd) {
    return {
        start: Math.max(0, (origin + base * dockScale - monitorStart - STAGE_EDGE_MARGIN) / dockScale),
        end: Math.max(0, (monitorEnd - STAGE_EDGE_MARGIN - (origin + (base + baseSize) * dockScale)) / dockScale),
    };
}

/** How far a panel moves its icons so that its grown background stays on the monitor. */
function dynamicPanelShift(room, startExp, endExp) {
    const minShift = startExp - room.start;
    const maxShift = room.end - endExp;
    return Math.max(minShift, Math.min(0, maxShift));
}

/** How far the icons move so that the zoomed row stays between limits.start and limits.end on the screen. */
function iconRowShift(limits, count, sizes, origin, centers, zoomOffset, sizeScales) {
    const { start, end, dockScale } = limits;

    let minEdge = Infinity;
    let maxEdge = -Infinity;
    for (let i = 0; i < count; i++) {
        const size = (sizes[i] || 48) * sizeScales[i] * dockScale;
        const center = origin + (centers[i] + zoomOffset) * dockScale;
        minEdge = Math.min(minEdge, center - size / 2);
        maxEdge = Math.max(maxEdge, center + size / 2);
    }

    let shift = 0;
    if (maxEdge > end) shift = (end - maxEdge) / dockScale;
    else if (minEdge < start) shift = (start - minEdge) / dockScale;

    if (minEdge + shift * dockScale < start) shift = (start - minEdge) / dockScale;
    return shift;
}

/**
 * The lists a scene is computed with, one place for each icon. A dock keeps them from frame to
 * frame, so that a frame makes no new ones.
 */
export function createSceneBuffers(count) {
    const list = value => new Array(count).fill(value);
    return {
        count,

        // What the frame engine found on each icon.
        sizes: list(0),
        isStatic: list(false),
        isUnbounded: list(false),
        isPanelBox: list(false),
        flipOffsets: list(0),
        flipStarts: list(null),
        gapOffsets: list(0),
        gapTargets: list(0),

        // Where each icon should be, before it is eased toward it.
        scaleX: list(1.0),
        scaleY: list(1.0),
        lateral: list(0),
        rise: list(0),
        angleX: list(0),
        angleY: list(0),
        angleZ: list(0),
        nextGapOffsets: list(0),
        flipDone: list(false),

        // Steps on the way there.
        orderedScales: list(1.0),
        orderedCenters: list(0),
        centers: list(0),
        magOffsets: list(0),
    };
}

/**
 * Works out one frame of the zoom.
 *
 * frame holds what does not belong to one icon:
 *   isVertical, dockPosition
 *   cursor            the pointer along the dock, in the dock's own pixels
 *   previousShift     the clusterShift of the frame before
 *   envelope          how much of the zoom applies, from clusterEnvelopeAt()
 *   pointerOnClock    the clock does not zoom, and neither do its neighbours while it is hovered
 *   axisVelocity      the smoothed speed of the pointer along the dock, in pixels a millisecond
 *   dt, now           the time since the frame before, and the time of this one, in milliseconds
 *   isDragging
 *   gapSpread, gapSpreadTarget
 *   zoom              the zoom settings, from zoomFromSettings()
 *   slots             where the icons rest, from getFixedSlots()
 *   origin            where the dock starts on the screen, along the dock
 *   rowLimits         { start, end, dockScale } on the screen that the icons must stay between, or null
 *   isDynamicPanel, panelRoom
 *                     for a panel, the room from panelRoom() that its background may grow into, or null
 *
 * buffers holds what belongs to each icon, in and out; see createSceneBuffers().
 *
 * Returns { smoothFactor, gapSpread, clusterShift, isZoomActive, leftExp, rightExp, topExp, botExp },
 * or null when the pointer position gives no usable numbers.
 */
export function computeScene(frame, buffers) {
    const { zoom, isVertical } = frame;
    const { orderedSlots, centersByBtn, orderToBtn, btnToOrder } = frame.slots;
    const n = buffers.count;
    const { sizes, isStatic, orderedScales, orderedCenters, magOffsets } = buffers;
    const scales = buffers.scaleX;
    const scalesY = buffers.scaleY;
    const scaledCenters = buffers.centers;
    const riseOffsets = buffers.rise;
    const anglesX = buffers.angleX;
    const anglesY = buffers.angleY;
    const anglesZ = buffers.angleZ;

    const zoomRange = zoom.max - 1.0;
    const zoomEnvelope = frame.pointerOnClock ? 0.0 : frame.envelope;
    const effectiveCursor = frame.cursor - frame.previousShift;
    const hovered = zoom.onlyHovered ? findHovered(effectiveCursor, orderedSlots, orderToBtn, buffers, zoom.iconSize) : -1;

    for (let orderIndex = 0; orderIndex < n; orderIndex++) {
        const btnIndex = orderToBtn[orderIndex];

        if (!zoom.enabled || isStatic[btnIndex]) {
            orderedScales[orderIndex] = 1.0;
            continue;
        }

        const dist = Math.abs(effectiveCursor - orderedSlots[orderIndex]);
        let calculatedScale;
        if (zoom.onlyHovered) calculatedScale = orderIndex === hovered ? zoom.max : 1.0;
        else calculatedScale = calculateScaleCurve(dist, zoom.radius, zoomRange, zoom.style);
        orderedScales[orderIndex] = 1.0 + (calculatedScale - 1.0) * zoomEnvelope;
    }

    orderedCenters[0] = orderedSlots[0];
    for (let orderIndex = 1; orderIndex < n; orderIndex++) {
        const prevW = sizes[orderToBtn[orderIndex - 1]];
        const currW = sizes[orderToBtn[orderIndex]];
        const prevScale = zoom.widthPush ? orderedScales[orderIndex - 1] : 1.0;
        const currScale = zoom.widthPush ? orderedScales[orderIndex] : 1.0;

        const originalGap = orderedSlots[orderIndex] - orderedSlots[orderIndex - 1];
        const gapFactor = Math.max(0.5, zoom.gapFactor);

        let prevExtra = (prevW * prevScale - prevW) / gapFactor;
        let currExtra = (currW * currScale - currW) / gapFactor;

        const prevIsStatic = isStatic[orderToBtn[orderIndex - 1]];
        const currIsStatic = isStatic[orderToBtn[orderIndex]];

        if (currIsStatic && prevScale > 1.0) currExtra += (prevW * (prevScale - 1.0)) * 0.25;
        if (prevIsStatic && currScale > 1.0) prevExtra += (currW * (currScale - 1.0)) * 0.25;

        orderedCenters[orderIndex] = orderedCenters[orderIndex - 1] + originalGap + prevExtra + currExtra;
    }

    const dockPos = frame.dockPosition;

    for (let i = 0; i < n; i++) {
        const orderIndex = btnToOrder[i];
        const rawScale = orderedScales[orderIndex];
        scales[i] = rawScale;
        scalesY[i] = rawScale;
        scaledCenters[i] = orderedCenters[orderIndex];

        if (zoom.enabled && zoom.rise > 0) {
            const normElevation = Math.max(0, (rawScale - 1.0) / (zoom.max - 1.0));
            const smoothElev = smoothstep(0.0, 1.0, normElevation);
            const riseAmount = smoothElev * zoom.rise;

            if (dockPos === 'BOTTOM') riseOffsets[i] = -riseAmount;
            else if (dockPos === 'TOP') riseOffsets[i] = riseAmount;
            else if (dockPos === 'LEFT') riseOffsets[i] = riseAmount;
            else if (dockPos === 'RIGHT') riseOffsets[i] = -riseAmount;
        } else {
            riseOffsets[i] = 0;
        }

        anglesZ[i] = 0;
        anglesY[i] = 0;
        anglesX[i] = 0;
        magOffsets[i] = 0;

        const canReact = !zoom.onlyHovered || orderIndex === hovered;
        if (zoom.enabled && canReact && !frame.pointerOnClock && !isStatic[i]) {
            const delta = effectiveCursor - orderedSlots[orderIndex];
            const dist = Math.abs(delta);
            const ratio = dist / zoom.radius;

            if (zoom.style === 'domino' && zoom.dominoTilt > 0) {
                if (dist < zoom.radius) {
                    const tiltSign = delta > 0 ? 1 : -1;
                    const envelope = Math.sin(ratio * Math.PI);
                    anglesZ[i] = tiltSign * envelope * zoom.dominoTilt;
                }
            } else if (zoom.style === 'cylinder' && zoom.cylinderAngle > 0) {
                if (dist < zoom.radius) {
                    const normDist = Math.max(-1.0, Math.min(1.0, delta / zoom.radius));
                    const smoothDrum = Math.sin(normDist * (Math.PI * 0.5));
                    const angleVal = -smoothDrum * zoom.cylinderAngle;
                    if (isVertical) anglesX[i] = angleVal;
                    else anglesY[i] = angleVal;
                }
            } else if (zoom.style === 'coverflow' && zoom.coverflowAngle > 0) {
                if (dist > 2 && dist < zoom.radius) {
                    const side = delta > 0 ? 1 : -1;
                    const smoothYaw = smoothstep(0.0, 0.85, ratio);
                    anglesY[i] = side * smoothYaw * zoom.coverflowAngle;
                }
            } else if (zoom.style === 'magnetic' && zoom.magneticStrength > 0) {
                if (dist < zoom.radius) {
                    const pullBell = Math.sin(ratio * Math.PI) * (1.0 - ratio);
                    const pull = pullBell * zoom.magneticStrength;
                    magOffsets[i] = (delta > 0 ? 1 : -1) * pull;
                }
            } else if (zoom.style === 'jelly') {
                if (dist < zoom.radius) {
                    anglesZ[i] = 0;

                    const bell = (Math.cos(ratio * Math.PI) + 1) * 0.5;
                    const vMotion = frame.axisVelocity;
                    const normDelta = delta / zoom.radius;

                    const velocityDrive = Math.max(-1.0, Math.min(1.0, vMotion * 0.5));
                    const positionDrive = Math.sin(normDelta * Math.PI);

                    const effectivePull = (positionDrive * 0.6 + velocityDrive * 0.4) * bell;

                    let dynamicStretch = 0;
                    let dynamicSquash = 0;

                    if (effectivePull >= 0) {
                        dynamicStretch = effectivePull * zoom.jellyStretch;
                        dynamicSquash = effectivePull * zoom.jellySquish;
                    } else {
                        const negPull = Math.abs(effectivePull);
                        dynamicStretch = -negPull * zoom.jellySquish;
                        dynamicSquash = -negPull * zoom.jellyStretch;
                    }

                    if (isVertical) {
                        scalesY[i] = Math.max(0.35, rawScale * (1.0 + dynamicStretch));
                        scales[i] = Math.max(0.35, rawScale * (1.0 - dynamicSquash));
                    } else {
                        scales[i] = Math.max(0.35, rawScale * (1.0 + dynamicStretch));
                        scalesY[i] = Math.max(0.35, rawScale * (1.0 - dynamicSquash));
                    }

                    magOffsets[i] = effectivePull * (zoom.jellyStretch * 24);
                }
            }
        }
    }

    // The pointer stays over the icon it is on while the icons before it grow.
    let mappedCursor = orderedCenters[0];
    if (n > 1) {
        if (effectiveCursor <= orderedSlots[0]) mappedCursor = orderedCenters[0] - (orderedSlots[0] - effectiveCursor);
        else if (effectiveCursor >= orderedSlots[n - 1]) mappedCursor = orderedCenters[n - 1] + (effectiveCursor - orderedSlots[n - 1]);
        else {
            for (let orderIndex = 0; orderIndex < n - 1; orderIndex++) {
                if (effectiveCursor >= orderedSlots[orderIndex] && effectiveCursor <= orderedSlots[orderIndex + 1]) {
                    const gap = orderedSlots[orderIndex + 1] - orderedSlots[orderIndex];
                    const tVal = gap > 0 ? (effectiveCursor - orderedSlots[orderIndex]) / gap : 0;
                    mappedCursor = orderedCenters[orderIndex] + tVal * (orderedCenters[orderIndex + 1] - orderedCenters[orderIndex]);
                    break;
                }
            }
        }
    }

    if (Number.isNaN(mappedCursor)) mappedCursor = orderedCenters[0] || 0;
    const zoomOffset = effectiveCursor - mappedCursor;
    if (Number.isNaN(zoomOffset)) return null;

    const gapEase = 1 - Math.exp(-frame.dt / GAP_EASE_MS);
    const gapSpread = approach(frame.gapSpread || 0, frame.gapSpreadTarget || 0, gapEase);

    const baseSmooth = frame.isDragging ? 0.35 : Math.max(0.08, Math.min(0.60, zoom.smoothness));
    const smoothFactor = 1 - Math.pow(1 - baseSmooth, frame.dt / REFERENCE_FRAME_MS);
    let leftExp = 0;
    let rightExp = 0;
    let topExp = 0;
    let botExp = 0;

    if (zoom.enabled && zoom.widthPush) {
        let minVis = Infinity;
        let maxVis = -Infinity;
        let origMin = Infinity;
        let origMax = -Infinity;

        for (let i = 0; i < n; i++) {
            if (buffers.isUnbounded[i]) continue;
            const c = scaledCenters[i] + zoomOffset;
            const half = sizes[i] * scales[i] / 2;
            if (c - half < minVis) minVis = c - half;
            if (c + half > maxVis) maxVis = c + half;

            const origC = centersByBtn[i];
            const origHalf = sizes[i] / 2;
            if (origC - origHalf < origMin) origMin = origC - origHalf;
            if (origC + origHalf > origMax) origMax = origC + origHalf;
        }

        if (minVis !== Infinity && origMin !== Infinity) {
            if (isVertical) {
                topExp = Math.max(0, origMin - minVis);
                botExp = Math.max(0, maxVis - origMax);
            } else {
                leftExp = Math.max(0, origMin - minVis);
                rightExp = Math.max(0, maxVis - origMax);
            }
        }
    }

    if (isVertical) {
        topExp += gapSpread;
        botExp += gapSpread;
    } else {
        leftExp += gapSpread;
        rightExp += gapSpread;
    }

    const isZoomActive = zoom.enabled && frame.envelope > 0.001;

    let clusterShift = 0;
    if (isZoomActive) {
        if (frame.isDynamicPanel) {
            if (frame.panelRoom)
                clusterShift = dynamicPanelShift(frame.panelRoom, isVertical ? topExp : leftExp, isVertical ? botExp : rightExp);
        } else if (frame.rowLimits) {
            clusterShift = iconRowShift(frame.rowLimits, n, sizes, frame.origin, scaledCenters, zoomOffset, isVertical ? scalesY : scales);
        }
    }

    const { lateral, flipDone, nextGapOffsets, flipOffsets, flipStarts, gapOffsets, gapTargets } = buffers;
    for (let i = 0; i < n; i++) {
        flipDone[i] = false;
        if (buffers.isPanelBox[i]) {
            lateral[i] = 0;
            nextGapOffsets[i] = gapOffsets[i];
            continue;
        }

        const zoomTrans = zoom.enabled ? (scaledCenters[i] + zoomOffset) - centersByBtn[i] : 0;

        let flipTrans = 0;
        if (flipOffsets[i] && flipStarts[i]) {
            const elapsed = frame.now - flipStarts[i];
            if (elapsed < FLIP_DURATION) flipTrans = flipOffsets[i] * (1.0 - easeOutCirc(elapsed / FLIP_DURATION));
            else flipDone[i] = true;
        }

        const gapOffset = approach(gapOffsets[i] || 0, gapTargets[i] || 0, gapEase);
        nextGapOffsets[i] = gapOffset;

        lateral[i] = zoomTrans + clusterShift + flipTrans + magOffsets[i] + gapOffset;
    }

    return { smoothFactor, gapSpread, clusterShift, isZoomActive, leftExp, rightExp, topExp, botExp };
}

/** Whether an icon is still far enough from where it should be to be worth another frame. */
export function needsAnotherFrame(targetScaleX, scaleX, targetScaleY, scaleY, targetLateral, lateral, targetRise, rise) {
    return Math.abs(targetScaleX - scaleX) > 0.002 ||
        Math.abs(targetScaleY - scaleY) > 0.002 ||
        Math.abs(targetLateral - lateral) > 0.1 ||
        Math.abs(targetRise - rise) > 0.1;
}

/**
 * The background for this frame, one step toward the size that holds the zoomed icons.
 *
 * base is the background at rest, { x, y, width, height }. prevLength and prevStart are its
 * size and position now, along the dock. buffer is the room kept around the icons.
 */
export function growBackground(base, prevLength, prevStart, scene, isVertical, buffer) {
    const startExp = isVertical ? scene.topExp : scene.leftExp;
    const endExp = isVertical ? scene.botExp : scene.rightExp;
    const baseLength = isVertical ? base.height : base.width;
    const baseStart = isVertical ? base.y : base.x;

    const startShift = startExp + (buffer / 2) - scene.clusterShift;
    const endShift = endExp + (buffer / 2) + scene.clusterShift;
    const targetLength = baseLength + startShift + endShift;
    const targetStart = baseStart - startShift;

    const nextLength = approach(prevLength || baseLength, targetLength, scene.smoothFactor);
    const nextStart = approach(prevStart, targetStart, scene.smoothFactor);
    const needsMoreFrames = Math.abs(targetLength - nextLength) > 0.2 || Math.abs(targetStart - nextStart) > 0.2;

    return isVertical
        ? { x: base.x, y: nextStart, width: base.width, height: nextLength, needsMoreFrames }
        : { x: nextStart, y: base.y, width: nextLength, height: base.height, needsMoreFrames };
}
