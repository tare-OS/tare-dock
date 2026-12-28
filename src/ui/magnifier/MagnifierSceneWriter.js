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


// Puts a zoom scene on the screen. This is the only place where a zoom frame changes the size,
// place or angle of an icon, or the size of the dock's background.

import { Perf } from '../../core/Perf.js';
import { approach, needsAnotherFrame, growBackground } from './MagnifierScene.js';
import { setEdgePivot, counterScaleIndicator, setActorTranslation, setCrispIconHiRes } from '../dock/DockButtonBase.js';


const DOCK_BG_BUFFER = 16;
const CRISP_HIRES_SCALE = 1.01;

/**
 * Moves every icon one step toward where the scene wants it, then sizes the background to hold them.
 *
 * btns are the dock's buttons, in the order of the lists in buffers. frame, buffers and scene
 * are what computeScene() was given and what it answered.
 *
 * Returns true while something is still on its way, so that another frame is needed.
 */
export function writeScene(dockActor, btns, frame, buffers, scene) {
    const { isVertical, dockPosition } = frame;
    const zoomEnabled = frame.zoom.enabled;
    const smoothFactor = scene.smoothFactor;
    const lateralAxis = isVertical ? 'translation_y' : 'translation_x';
    const riseAxis = isVertical ? 'translation_x' : 'translation_y';

    let needsMoreFrames = false;

    for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        if (buffers.isPanelBox[i]) {
            b.scale_x = 1.0;
            b.scale_y = 1.0;
            b[lateralAxis] = 0;
            b[riseAxis] = 0;
            continue;
        }

        if (buffers.flipDone[i]) {
            b._flipOffset = 0;
            b._flipStartTime = null;
        }
        b._gapOffset = buffers.nextGapOffsets[i];

        b.remove_transition('scale-x');
        b.remove_transition('scale-y');
        b.remove_transition('translation-x');
        b.remove_transition('translation-y');
        b.remove_transition('rotation-angle-z');
        b.remove_transition('rotation-angle-y');
        b.remove_transition('rotation-angle-x');

        const targetScaleX = buffers.scaleX[i];
        const targetScaleY = buffers.scaleY[i];
        const targetLateral = buffers.lateral[i];
        const targetRise = buffers.rise[i];
        const targetAngleZ = buffers.angleZ[i];
        const targetAngleY = buffers.angleY[i];
        const targetAngleX = buffers.angleX[i];

        const curScaleX = b.scale_x;
        const curScaleY = b.scale_y;
        const curLateral = b[lateralAxis];
        const curRise = b[riseAxis];
        const curAngleZ = b.rotation_angle_z;
        const curAngleY = b.rotation_angle_y;
        const curAngleX = b.rotation_angle_x;

        const prevScaleX = Number.isFinite(curScaleX) ? curScaleX : 1.0;
        const prevScaleY = Number.isFinite(curScaleY) ? curScaleY : 1.0;
        const prevLateral = Number.isFinite(curLateral) ? curLateral : 0.0;
        const prevRise = Number.isFinite(curRise) ? curRise : 0.0;
        const prevAngleZ = Number.isFinite(curAngleZ) ? curAngleZ : 0.0;
        const prevAngleY = Number.isFinite(curAngleY) ? curAngleY : 0.0;
        const prevAngleX = Number.isFinite(curAngleX) ? curAngleX : 0.0;

        const smoothScaleX = approach(prevScaleX, targetScaleX, smoothFactor);
        const smoothScaleY = approach(prevScaleY, targetScaleY, smoothFactor);
        const smoothLateral = approach(prevLateral, targetLateral, smoothFactor);
        const smoothRise = approach(prevRise, targetRise, smoothFactor);
        const smoothAngleZ = approach(prevAngleZ, targetAngleZ, smoothFactor);
        const smoothAngleY = approach(prevAngleY, targetAngleY, smoothFactor);
        const smoothAngleX = approach(prevAngleX, targetAngleX, smoothFactor);

        if (needsAnotherFrame(targetScaleX, smoothScaleX, targetScaleY, smoothScaleY, targetLateral, smoothLateral, targetRise, smoothRise))
            needsMoreFrames = true;

        // Most buttons keep most of their values from one frame to the next, and
        // a value the button already has is not written again. The translations
        // are stored as floats, so those are compared as floats.
        let written = 0;
        if (zoomEnabled) {
            if (smoothScaleX !== curScaleX) { b.scale_x = smoothScaleX; written++; }
            if (smoothScaleY !== curScaleY) { b.scale_y = smoothScaleY; written++; }
            if (smoothAngleZ !== curAngleZ) { b.rotation_angle_z = smoothAngleZ; written++; }
            if (smoothAngleY !== curAngleY) { b.rotation_angle_y = smoothAngleY; written++; }
            if (smoothAngleX !== curAngleX) { b.rotation_angle_x = smoothAngleX; written++; }
            setCrispIconHiRes(b, smoothScaleX > CRISP_HIRES_SCALE || smoothScaleY > CRISP_HIRES_SCALE);
        }

        if (Math.fround(smoothLateral) !== curLateral) { b[lateralAxis] = smoothLateral; written++; }
        if (Math.fround(smoothRise) !== curRise) { b[riseAxis] = smoothRise; written++; }
        if (Perf.enabled) {
            Perf.count('zoom.values.written', written);
            Perf.count('zoom.values.kept', (zoomEnabled ? 7 : 2) - written);
        }

        writeIconParts(b, zoomEnabled, dockPosition, smoothScaleX, smoothScaleY);
    }

    if (writeBackground(dockActor, frame, scene)) needsMoreFrames = true;
    return needsMoreFrames;
}

/** Keeps what sits inside a button the size it has at rest: the running indicator, and the icon's own offset. */
function writeIconParts(b, zoomEnabled, dockPosition, scaleX, scaleY) {
    const appBox = b.get_child ? b.get_child() : null;
    if (!appBox || !appBox.get_children) return;

    const boxKids = appBox.get_children();
    for (let k = 0; k < boxKids.length; k++) {
        const c = boxKids[k];
        if (c._isHoverBg) continue;

        if (c._isIndicator) {
            c.remove_transition('scale-x');
            c.remove_transition('scale-y');
            c.remove_transition('translation-x');
            c.remove_transition('translation-y');

            if (zoomEnabled) {
                counterScaleIndicator(c, dockPosition, scaleX, scaleY);
            } else {
                setEdgePivot(c, dockPosition);
                c.scale_x = c._baseScaleX !== undefined ? c._baseScaleX : 1.0;
                c.scale_y = c._baseScaleY !== undefined ? c._baseScaleY : 1.0;
                c.translation_x = c._baseTx || 0;
                c.translation_y = c._baseTy || 0;
            }
        } else {
            c.remove_transition('translation-x');
            c.remove_transition('translation-y');
            if (zoomEnabled) setActorTranslation(c, c._baseTx || 0, c._baseTy || 0);
        }
    }
}

function stopBackgroundAnimations(bg) {
    bg.remove_all_transitions();
    bg.scale_x = 1.0;
    bg.scale_y = 1.0;
    bg.translation_x = 0;
    bg.translation_y = 0;
}

/** Grows the background around the zoomed icons, or puts it back when nothing needs the room. Returns true while it is still growing. */
function writeBackground(dockActor, frame, scene) {
    const bg = dockActor.bgActor;
    // The background of a full bar already spans the edge.
    if (!bg || !dockActor.boxActor || frame.isFullBar) return false;

    const baseW = bg._baseW || dockActor.boxActor.width;
    const baseH = bg._baseH || dockActor.boxActor.height;
    const baseX = bg._baseX !== undefined
        ? bg._baseX
        : (dockActor.width - baseW) / 2;
    const baseY = bg._baseY !== undefined
        ? bg._baseY
        : (dockActor.height - baseH) / 2;

    let needsMoreFrames = false;
    if (scene.leftExp > 0 || scene.rightExp > 0 || scene.topExp > 0 || scene.botExp > 0) {
        stopBackgroundAnimations(bg);

        const base = { x: baseX, y: baseY, width: baseW, height: baseH };
        const next = frame.isVertical
            ? growBackground(base, bg.height, bg.y, scene, true, frame.isDynamicPanel ? 0 : DOCK_BG_BUFFER)
            : growBackground(base, bg.width, bg.x, scene, false, frame.isDynamicPanel ? 0 : DOCK_BG_BUFFER);
        needsMoreFrames = next.needsMoreFrames;

        bg.set_position(next.x, next.y);
        bg.set_size(next.width, next.height);
    } else if (
        Math.abs(bg.width - baseW) > 0.5 ||
        Math.abs(bg.height - baseH) > 0.5 ||
        Math.abs(bg.x - baseX) > 0.5 ||
        Math.abs(bg.y - baseY) > 0.5
    ) {
        stopBackgroundAnimations(bg);
        bg.set_position(baseX, baseY);
        bg.set_size(baseW, baseH);
    } else {
        return false;
    }

    if (dockActor._dockUI && dockActor._dockUI.dockBlur) dockActor._dockUI.dockBlur.syncGeometry();
    return needsMoreFrames;
}
