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


import { test, assertEqual, assertClose, assertDeepEqual, assertTrue, assertFalse } from './lib/assert.js';
import { makeFrame, makeBuffers, SLOTS } from './lib/sceneFrames.js';
import {
    approach,
    smoothstep,
    normalizeZoomStyle,
    calculateScaleCurve,
    clusterEnvelopeAt,
    zoomFromSettings,
    panelRoom,
    createSceneBuffers,
    computeScene,
    needsAnotherFrame,
    growBackground,
} from '../src/ui/magnifier/MagnifierScene.js';

// Five icons of 48 pixels, 60 pixels apart, with the pointer on the middle one unless a test moves it.
const MIDDLE = 2;

function sceneOf(frameChanges = {}, bufferChanges = {}) {
    const buffers = makeBuffers(bufferChanges);
    const scene = computeScene(makeFrame(frameChanges), buffers);
    return { scene, buffers };
}

test('approach moves a part of the way and lands when it is close', () => {
    assertClose(approach(0, 10, 0.25), 2.5);
    assertEqual(approach(9.999, 10, 0.25), 10);
    assertEqual(approach(10, 10, 0.25), 10);
});

test('smoothstep is 0 before the first edge, 1 after the second and half way in the middle', () => {
    assertEqual(smoothstep(0, 1, -1), 0);
    assertEqual(smoothstep(0, 1, 2), 1);
    assertClose(smoothstep(0, 1, 0.5), 0.5);
});

test('normalizeZoomStyle maps the old style names and falls back to fluid', () => {
    assertEqual(normalizeZoomStyle('macos'), 'fluid');
    assertEqual(normalizeZoomStyle('jelly-hover'), 'jelly');
    assertEqual(normalizeZoomStyle(''), 'fluid');
    assertEqual(normalizeZoomStyle('domino'), 'domino');
});

const SETTINGS = {
    hoverZoom: true,
    hoverZoomFactor: 1.4,
    iconSize: 48,
    hoverZoomStyle: 'macos',
    hoverZoomRise: 16,
    hoverZoomWidth: true,
    hoverZoomRadius: 3.5,
    hoverZoomGapFactor: 2.3,
    hoverZoomSmoothness: 0.26,
    hoverZoomDominoTilt: 14,
    hoverZoomCylinderAngle: 32,
    hoverZoomMagneticStrength: 12,
    hoverZoomJellyStretch: 0.75,
    hoverZoomJellySquish: 0.50,
    hoverZoomCoverflowAngle: 38,
};

test('zoomFromSettings doubles the zoom the setting names and reaches 3.5 icons far', () => {
    const zoom = zoomFromSettings(SETTINGS, false);
    assertTrue(zoom.enabled);
    assertClose(zoom.max, 1.8);
    assertEqual(zoom.radius, 168);
    assertEqual(zoom.iconSize, 48);
    assertEqual(zoom.style, 'fluid');
    assertEqual(zoom.gapFactor, 2.3);
    assertEqual(zoom.rise, 16);
    assertTrue(zoom.widthPush);
});

test('zoomFromSettings turns the zoom off when the setting is off or the start menu is open', () => {
    const off = zoomFromSettings({ ...SETTINGS, hoverZoom: false }, false);
    assertFalse(off.enabled);
    assertEqual(off.max, 1.0);

    assertFalse(zoomFromSettings(SETTINGS, true).enabled);
    assertFalse(zoomFromSettings({ ...SETTINGS, hoverZoomFactor: 1.0 }, false).enabled);
});

test('zoomFromSettings: with no spread only the icon under the pointer zooms', () => {
    const none = zoomFromSettings({ ...SETTINGS, hoverZoomRadius: 0 }, false);
    assertTrue(none.onlyHovered);
    assertEqual(none.radius, 48);
    assertFalse(zoomFromSettings({ ...SETTINGS, hoverZoomRadius: 1 }, false).onlyHovered);
    assertFalse(zoomFromSettings(SETTINGS, false).onlyHovered);
});

test('with no spread, the icon under the pointer is at full zoom up to its edges and the others rest', () => {
    for (const style of ['fluid', 'domino', 'cylinder', 'magnetic', 'jelly', 'coverflow']) {
        for (const offset of [-20, 0, 20]) {
            const { buffers } = sceneOf({
                cursor: SLOTS[MIDDLE] + offset,
                zoom: { style, radius: 48, onlyHovered: true },
            });
            const others = buffers.scaleX.filter((_, i) => i !== MIDDLE);
            assertDeepEqual(others, [1, 1, 1, 1], `${style} at ${offset}: the others`);
            assertDeepEqual(buffers.angleZ.filter((_, i) => i !== MIDDLE), [0, 0, 0, 0], `${style} at ${offset}: their tilt`);
            if (style !== 'jelly') assertClose(buffers.scaleX[MIDDLE], makeFrame().zoom.max, `${style} at ${offset}`);
        }
    }
});

test('with no spread, the pointer between two icons zooms the closer one', () => {
    const between = SLOTS[MIDDLE] + 31;
    const { buffers } = sceneOf({ cursor: between, zoom: { radius: 48, onlyHovered: true } });
    assertEqual(buffers.scaleX[MIDDLE], 1);
    assertTrue(buffers.scaleX[MIDDLE + 1] > 1.5);
});

test('zoomFromSettings falls back to the defaults for values that are missing or zero', () => {
    const zoom = zoomFromSettings({ hoverZoom: true, hoverZoomFactor: 1.4, iconSize: 48, hoverZoomRise: 0, hoverZoomWidth: false }, false);
    assertEqual(zoom.style, 'fluid');
    assertEqual(zoom.radius, 168);
    assertEqual(zoom.gapFactor, 2.0);
    assertEqual(zoom.smoothness, 0.26);
    assertEqual(zoom.dominoTilt, 14);
    assertEqual(zoom.cylinderAngle, 32);
    assertEqual(zoom.magneticStrength, 12);
    assertEqual(zoom.jellyStretch, 0.75);
    assertEqual(zoom.jellySquish, 0.50);
    assertEqual(zoom.coverflowAngle, 38);
    assertEqual(zoom.rise, 0);
});

test('every zoom style is at full zoom under the pointer and at rest one radius away', () => {
    for (const style of ['fluid', 'domino', 'cylinder', 'magnetic', 'jelly', 'coverflow']) {
        assertClose(calculateScaleCurve(0, 100, 0.8, style), 1.8, style);
        assertEqual(calculateScaleCurve(100, 100, 0.8, style), 1.0, style);
    }
});

test('the fluid curve is half way up at half the radius', () => {
    assertClose(calculateScaleCurve(50, 100, 0.8, 'fluid'), 1.4);
});

test('the envelope is 1 along the icons and fades out beyond the last one', () => {
    // Icons of 100 pixels fade over 90.
    assertEqual(clusterEnvelopeAt(150, 100, 300, 100), 1);
    assertClose(clusterEnvelopeAt(345, 100, 300, 100), 0.5);
    assertClose(clusterEnvelopeAt(55, 100, 300, 100), 0.5);
    assertEqual(clusterEnvelopeAt(390, 100, 300, 100), 0);
});

test('the envelope fades over at least 40 pixels, however small the icons', () => {
    assertClose(clusterEnvelopeAt(320, 100, 300, 16), 0.5);
});

test('createSceneBuffers gives every list one place for each icon', () => {
    const buffers = createSceneBuffers(7);
    assertEqual(buffers.count, 7);
    for (const name of ['sizes', 'isStatic', 'scaleX', 'scaleY', 'lateral', 'rise', 'angleX', 'angleY', 'angleZ', 'nextGapOffsets', 'flipDone'])
        assertEqual(buffers[name].length, 7, name);
});

test('with zoom off every icon stays at rest', () => {
    const { scene, buffers } = sceneOf({ zoom: { enabled: false, max: 1.0 } });
    assertDeepEqual(Array.from(buffers.scaleX), [1, 1, 1, 1, 1]);
    assertDeepEqual(Array.from(buffers.lateral), [0, 0, 0, 0, 0]);
    assertDeepEqual(Array.from(buffers.rise), [0, 0, 0, 0, 0]);
    assertFalse(scene.isZoomActive);
    assertEqual(scene.clusterShift, 0);
});

test('the icon under the pointer is at full zoom and its neighbours match each other', () => {
    const { scene, buffers } = sceneOf();
    assertClose(buffers.scaleX[MIDDLE], 2.0);
    assertClose(buffers.scaleY[MIDDLE], 2.0);
    assertClose(buffers.scaleX[1], buffers.scaleX[3]);
    assertClose(buffers.scaleX[0], buffers.scaleX[4]);
    assertTrue(buffers.scaleX[1] > 1 && buffers.scaleX[1] < 2);
    assertTrue(scene.isZoomActive);
});

test('a zoomed icon pushes its neighbours apart by the same distance on both sides', () => {
    const { scene, buffers } = sceneOf();
    assertClose(buffers.lateral[MIDDLE], 0);
    assertTrue(buffers.lateral[3] > 0);
    assertClose(buffers.lateral[1], -buffers.lateral[3]);
    assertClose(buffers.lateral[0], -buffers.lateral[4]);
    assertTrue(scene.leftExp > 0);
    assertClose(scene.leftExp, scene.rightExp);
    assertEqual(scene.topExp, 0);
});

test('without width push the icons stay where they are and the background does not grow', () => {
    const { scene, buffers } = sceneOf({ zoom: { widthPush: false } });
    assertDeepEqual(Array.from(buffers.lateral), [0, 0, 0, 0, 0]);
    assertEqual(scene.leftExp, 0);
    assertEqual(scene.rightExp, 0);
});

test('a vertical dock grows its background up and down', () => {
    const { scene } = sceneOf({ isVertical: true, dockPosition: 'LEFT' });
    assertTrue(scene.topExp > 0);
    assertClose(scene.topExp, scene.botExp);
    assertEqual(scene.leftExp, 0);
});

test('the icon under the pointer rises away from the edge the dock is on', () => {
    const riseAt = dockPosition => sceneOf({ dockPosition, isVertical: dockPosition === 'LEFT' || dockPosition === 'RIGHT' }).buffers.rise[MIDDLE];
    assertClose(riseAt('BOTTOM'), -16);
    assertClose(riseAt('TOP'), 16);
    assertClose(riseAt('LEFT'), 16);
    assertClose(riseAt('RIGHT'), -16);
});

test('an icon that does not zoom keeps its size', () => {
    const { buffers } = sceneOf({}, { isStatic: [false, false, true, false, false] });
    assertEqual(buffers.scaleX[MIDDLE], 1);
    assertEqual(buffers.rise[MIDDLE], 0);
    assertTrue(buffers.scaleX[1] > 1);
});

test('the zoom fades with the envelope', () => {
    const { buffers } = sceneOf({ envelope: 0.5 });
    assertClose(buffers.scaleX[MIDDLE], 1.5);
});

test('nothing zooms while the pointer is on the clock', () => {
    const { buffers } = sceneOf({ pointerOnClock: true });
    assertDeepEqual(Array.from(buffers.scaleX), [1, 1, 1, 1, 1]);
});

test('the pointer between two icons zooms both the same', () => {
    const { buffers } = sceneOf({ cursor: (SLOTS[1] + SLOTS[2]) / 2 });
    assertClose(buffers.scaleX[1], buffers.scaleX[2]);
    assertTrue(buffers.scaleX[1] > 1.5 && buffers.scaleX[1] < 2.0);
});

test('last frame’s shift is taken off the pointer before the zoom is worked out', () => {
    const shifted = sceneOf({ cursor: SLOTS[MIDDLE] + 30, previousShift: 30, zoom: { widthPush: false } });
    assertClose(shifted.buffers.scaleX[MIDDLE], 2.0);
});

test('domino tilts the neighbours toward the pointer and leaves the icon under it upright', () => {
    const { buffers } = sceneOf({ zoom: { style: 'domino' } });
    assertEqual(buffers.angleZ[MIDDLE], 0);
    assertTrue(buffers.angleZ[1] > 0);
    assertClose(buffers.angleZ[1], -buffers.angleZ[3]);
    assertEqual(buffers.angleY[1], 0);
});

test('cylinder turns the icons around the axis that runs along the dock', () => {
    const horizontal = sceneOf({ zoom: { style: 'cylinder' } }).buffers;
    assertTrue(horizontal.angleY[1] < 0);
    assertClose(horizontal.angleY[1], -horizontal.angleY[3]);
    assertEqual(horizontal.angleX[1], 0);

    const vertical = sceneOf({ zoom: { style: 'cylinder' }, isVertical: true, dockPosition: 'LEFT' }).buffers;
    assertTrue(vertical.angleX[1] < 0);
    assertEqual(vertical.angleY[1], 0);
});

test('coverflow turns the neighbours and leaves the icon under the pointer flat', () => {
    const { buffers } = sceneOf({ zoom: { style: 'coverflow' } });
    assertEqual(buffers.angleY[MIDDLE], 0);
    assertTrue(buffers.angleY[1] > 0);
    assertClose(buffers.angleY[1], -buffers.angleY[3]);
});

test('magnetic pulls the neighbours toward the pointer', () => {
    const pulled = sceneOf({ zoom: { style: 'magnetic', widthPush: false } }).buffers;
    assertTrue(pulled.lateral[1] > 0);
    assertClose(pulled.lateral[1], -pulled.lateral[3]);
    assertEqual(pulled.lateral[MIDDLE], 0);
});

test('jelly stretches an icon along the dock on one side of the pointer and squashes it on the other', () => {
    const { buffers } = sceneOf({ zoom: { style: 'jelly' } });
    assertClose(buffers.scaleX[MIDDLE], buffers.scaleY[MIDDLE]);
    assertTrue(buffers.scaleX[1] > buffers.scaleY[1]);
    assertTrue(buffers.scaleX[3] < buffers.scaleY[3]);
});

test('jelly leans with the speed of the pointer', () => {
    const still = sceneOf({ zoom: { style: 'jelly' } }).buffers;
    const moving = sceneOf({ zoom: { style: 'jelly' }, axisVelocity: 1.5 }).buffers;
    assertTrue(moving.scaleX[MIDDLE] > still.scaleX[MIDDLE]);
    assertTrue(moving.scaleY[MIDDLE] < still.scaleY[MIDDLE]);
});

test('the gap for a dragged-in icon opens over time and widens the background', () => {
    const { scene } = sceneOf({ gapSpread: 0, gapSpreadTarget: 10, dt: 70, zoom: { enabled: false, max: 1.0 } });
    assertClose(scene.gapSpread, 10 * (1 - Math.exp(-1)));
    assertClose(scene.leftExp, scene.gapSpread);
    assertClose(scene.rightExp, scene.gapSpread);
});

test('an icon moves toward its own gap offset, which is added to its place', () => {
    const { buffers } = sceneOf({ dt: 70, zoom: { enabled: false, max: 1.0 } }, { gapTargets: [0, 0, 0, 20, 0] });
    const expected = 20 * (1 - Math.exp(-1));
    assertClose(buffers.nextGapOffsets[3], expected);
    assertClose(buffers.lateral[3], expected);
    assertEqual(buffers.nextGapOffsets[0], 0);
});

test('an icon that changed places slides from where it was', () => {
    const half = sceneOf({ now: 5150, zoom: { enabled: false, max: 1.0 } }, { flipOffsets: [0, 40, 0, 0, 0], flipStarts: [null, 5000, null, null, null] }).buffers;
    assertClose(half.lateral[1], 40 * (1 - Math.sqrt(0.75)));
    assertFalse(half.flipDone[1]);

    const over = sceneOf({ now: 5300, zoom: { enabled: false, max: 1.0 } }, { flipOffsets: [0, 40, 0, 0, 0], flipStarts: [null, 5000, null, null, null] }).buffers;
    assertEqual(over.lateral[1], 0);
    assertTrue(over.flipDone[1]);
    assertFalse(over.flipDone[0]);
});

test('a panel box is left alone', () => {
    const { buffers } = sceneOf({ dt: 70 }, { isPanelBox: [true, false, false, false, false], isStatic: [true, false, false, false, false], gapTargets: [20, 0, 0, 0, 0] });
    assertEqual(buffers.nextGapOffsets[0], 0);
    assertFalse(buffers.flipDone[0]);
});

test('the smoothing is the setting at 60 frames a second and stronger over a longer frame', () => {
    assertClose(sceneOf({ dt: 1000 / 60 }).scene.smoothFactor, 0.26);
    assertClose(sceneOf({ dt: 2000 / 60 }).scene.smoothFactor, 1 - 0.74 * 0.74);
});

test('the smoothing setting is kept between 0.08 and 0.60, and a drag has its own', () => {
    assertClose(sceneOf({ dt: 1000 / 60, zoom: { smoothness: 0.01 } }).scene.smoothFactor, 0.08);
    assertClose(sceneOf({ dt: 1000 / 60, zoom: { smoothness: 0.9 } }).scene.smoothFactor, 0.60);
    assertClose(sceneOf({ dt: 1000 / 60, isDragging: true }).scene.smoothFactor, 0.35);
});

test('icons that would pass the end of the screen are shifted back, all by the same distance', () => {
    const free = sceneOf().buffers;
    // The last icon ends at 364 at rest and further out when zoomed.
    const { scene, buffers } = sceneOf({ rowLimits: { start: -1000, end: 370, dockScale: 1 } });
    assertTrue(scene.clusterShift < 0);
    for (let i = 0; i < 5; i++) assertClose(buffers.lateral[i], free.lateral[i] + scene.clusterShift, `icon ${i}`);

    const edge = SLOTS[4] + buffers.lateral[4] + 48 * buffers.scaleX[4] / 2;
    assertClose(edge, 370);
});

test('icons that would pass the start of the screen are shifted forward', () => {
    const { scene, buffers } = sceneOf({ rowLimits: { start: 70, end: 5000, dockScale: 1 } });
    assertTrue(scene.clusterShift > 0);
    assertClose(SLOTS[0] + buffers.lateral[0] - 48 * buffers.scaleX[0] / 2, 70);
});

test('when the icons fit neither way, the start of the screen is the one they keep', () => {
    const { buffers } = sceneOf({ rowLimits: { start: 70, end: 370, dockScale: 1 } });
    assertClose(SLOTS[0] + buffers.lateral[0] - 48 * buffers.scaleX[0] / 2, 70);
});

test('the limits are in screen pixels and the shift in the dock’s own', () => {
    const { scene, buffers } = sceneOf({ origin: 100, rowLimits: { start: -1000, end: 800, dockScale: 2 } });
    const edge = 100 + (SLOTS[4] + buffers.lateral[4] + 48 * buffers.scaleX[4] / 2) * 2;
    assertTrue(scene.clusterShift < 0);
    assertClose(edge, 800);
});

test('no limits and no zoom both mean no shift', () => {
    assertEqual(sceneOf({ rowLimits: null }).scene.clusterShift, 0);
    assertEqual(sceneOf({ rowLimits: { start: 0, end: 370, dockScale: 1 }, envelope: 0 }).scene.clusterShift, 0);
});

test('panelRoom is the free space on each side of the background, in the dock’s own pixels', () => {
    // A background from 300 to 700 on a monitor from 0 to 1000, 8 pixels kept free at each end.
    assertDeepEqual(panelRoom(100, 200, 400, 1, 0, 1000), { start: 292, end: 292 });
    // At twice the size the background ends past the monitor: no room is not less than none.
    assertDeepEqual(panelRoom(100, 200, 400, 2, 0, 1000), { start: 246, end: 0 });
});

test('a panel shifts only by what does not fit in the room it has', () => {
    const roomy = sceneOf({ isDynamicPanel: true, panelRoom: { start: 500, end: 500 } }).scene;
    assertEqual(roomy.clusterShift, 0);

    const tightEnd = sceneOf({ isDynamicPanel: true, panelRoom: { start: 500, end: 0 } }).scene;
    assertClose(tightEnd.clusterShift, -tightEnd.rightExp);

    const tightStart = sceneOf({ isDynamicPanel: true, panelRoom: { start: 0, end: 500 } }).scene;
    assertClose(tightStart.clusterShift, tightStart.leftExp);

    assertEqual(sceneOf({ isDynamicPanel: true, panelRoom: null }).scene.clusterShift, 0);
});

test('a pointer position that is not a number gives no scene', () => {
    assertEqual(sceneOf({ cursor: NaN }).scene, null);
});

test('another frame is needed while a scale or a position is still on its way', () => {
    assertFalse(needsAnotherFrame(1.5, 1.5, 2, 2, 10, 10, -4, -4));
    assertTrue(needsAnotherFrame(1.5, 1.497, 2, 2, 10, 10, -4, -4));
    assertTrue(needsAnotherFrame(1.5, 1.5, 2, 1.997, 10, 10, -4, -4));
    assertTrue(needsAnotherFrame(1.5, 1.5, 2, 2, 10, 9.8, -4, -4));
    assertTrue(needsAnotherFrame(1.5, 1.5, 2, 2, 10, 10, -4, -3.8));
    assertFalse(needsAnotherFrame(1.5, 1.499, 2, 2.001, 10, 10.05, -4, -4.05));
});

test('the background grows toward both ends of a horizontal dock, with room around the icons', () => {
    const base = { x: 20, y: 4, width: 400, height: 60 };
    const scene = { leftExp: 30, rightExp: 50, topExp: 0, botExp: 0, clusterShift: 0, smoothFactor: 1 };
    const grown = growBackground(base, 400, 20, scene, false, 16);
    assertDeepEqual(grown, { x: -18, y: 4, width: 496, height: 60, needsMoreFrames: false });
});

test('the background follows the shift of the icons', () => {
    const base = { x: 20, y: 4, width: 400, height: 60 };
    const scene = { leftExp: 30, rightExp: 50, topExp: 0, botExp: 0, clusterShift: -10, smoothFactor: 1 };
    const grown = growBackground(base, 400, 20, scene, false, 0);
    assertDeepEqual(grown, { x: -20, y: 4, width: 480, height: 60, needsMoreFrames: false });
});

test('the background of a vertical dock grows up and down, a part of the way each frame', () => {
    const base = { x: 4, y: 20, width: 60, height: 400 };
    const scene = { leftExp: 0, rightExp: 0, topExp: 30, botExp: 50, clusterShift: 0, smoothFactor: 0.5 };
    const grown = growBackground(base, 400, 20, scene, true, 0);
    assertDeepEqual(grown, { x: 4, y: 5, width: 60, height: 440, needsMoreFrames: true });
});
