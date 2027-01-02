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


import { Settings } from '../src/core/SettingsManager.js';
import { createFakeSettings, FakeActor } from './lib/fakes.js';
import { test, assertEqual, assertClose, assertDeepEqual, assertTrue, assertFalse } from './lib/assert.js';
import {
    easeOutCirc,
    axisSpan,
    isStaticItem,
    getDockButtons,
    getStyleTraits,
    getFixedSlots,
    hasEveryPlace,
    getPanelSideActors,
    isPointerInIconCorridor,
    isPointerWithinDockBounds,
    getDockReachRect,
    rememberAwayReach,
    forgetAwayReach,
    isPointerKnownAway,
    AWAY_REACH_TTL_MS,
    getZoomTextureSize,
} from '../src/ui/magnifier/MagnifierMath.js';


function withSettings(values, fn) {
    Settings.init(createFakeSettings({
        'full-width': false,
        'hybrid-panel-mode': false,
        'dynamic-panel': false,
        'dock-position': 'BOTTOM',
        'icon-size': 48,
        'hover-zoom-radius': 2.0,
        ...values,
    }));
    try {
        fn();
    } finally {
        Settings.destroy();
    }
}

function button(x, width, y = 0, height = 48) {
    return {
        x, y, width, height,
        has_allocation: () => true,
    };
}

// What Clutter answers for an icon that was at (x, y) and now waits for a layout pass: 0 for
// where it is, and its last place only when asked for that.
function waitingButton(x, width, y = 0, height = 48) {
    return {
        x: 0, y: 0, width, height,
        has_allocation: () => false,
        allocation: { x1: x, y1: y, x2: x + width, y2: y + height },
    };
}

test('easeOutCirc: starts at 0, ends at 1, eases out', () => {
    assertEqual(easeOutCirc(0), 0);
    assertEqual(easeOutCirc(1), 1);
    assertClose(easeOutCirc(0.5), Math.sqrt(0.75));
});

test('axisSpan: picks the axis that matches the dock orientation', () => {
    const actor = new FakeActor({ x: 10, y: 20, width: 30, height: 40 });
    assertDeepEqual(axisSpan(actor, false), [10, 40]);
    assertDeepEqual(axisSpan(actor, true), [20, 60]);
});

test('isStaticItem: separators, clocks and pills do not magnify', () => {
    assertTrue(isStaticItem(new FakeActor({ styleClass: 'dock-separator' })));
    assertTrue(isStaticItem(new FakeActor({ styleClass: 'clock-module extra' })));
    assertTrue(isStaticItem(new FakeActor({ _isStatic: true })));
});

test('isStaticItem: traits handed in are used instead of asking the actor again', () => {
    assertTrue(isStaticItem(new FakeActor({ styleClass: 'dock-app-button' }), getStyleTraits('dock-separator')));
    assertFalse(isStaticItem(new FakeActor({ styleClass: 'dock-separator' }), getStyleTraits('')));
    assertFalse(isStaticItem(new FakeActor({ styleClass: 'dock-app-button', _isOverflowBtn: true }), getStyleTraits('dock-separator')));
});

test('getStyleTraits: reads what each kind of dock item is from its style class', () => {
    assertDeepEqual(getStyleTraits('dock-app-button'), { isButton: true, isStatic: false, isClock: false, isPanelBox: false, isUnbounded: false });
    assertDeepEqual(getStyleTraits('dock-separator'), { isButton: true, isStatic: true, isClock: false, isPanelBox: false, isUnbounded: false });
    assertDeepEqual(getStyleTraits('extra clock-module'), { isButton: true, isStatic: true, isClock: true, isPanelBox: false, isUnbounded: true });
    assertDeepEqual(getStyleTraits('dock-drag-handle'), { isButton: false, isStatic: true, isClock: false, isPanelBox: false, isUnbounded: true });
    assertDeepEqual(getStyleTraits('dhruva-music-pill'), { isButton: true, isStatic: true, isClock: false, isPanelBox: false, isUnbounded: true });
    assertDeepEqual(getStyleTraits('dhruva-hybrid-panel-box'), { isButton: false, isStatic: false, isClock: false, isPanelBox: true, isUnbounded: false });
});

test('getStyleTraits: an actor without a style class has none of them', () => {
    const none = { isButton: false, isStatic: false, isClock: false, isPanelBox: false, isUnbounded: false };
    assertDeepEqual(getStyleTraits(null), none);
    assertDeepEqual(getStyleTraits(''), none);
});

test('getDockButtons: hands out the traits of the buttons it returns, in the same order', () => {
    withSettings({}, () => {
        const app = new FakeActor({ styleClass: 'dock-app-button' });
        const spacer = new FakeActor({ styleClass: 'spacer' });
        const separator = new FakeActor({ styleClass: 'dock-separator' });
        const dock = new FakeActor({});
        dock.boxActor = new FakeActor({ children: [app, spacer, separator] });

        const traits = [];
        assertDeepEqual(getDockButtons(dock, traits).map(b => b.get_style_class_name()), ['dock-app-button', 'dock-separator']);
        assertDeepEqual(traits.map(t => t.isStatic), [false, true]);
    });
});

test('isStaticItem: app buttons and the overflow button do magnify', () => {
    assertFalse(isStaticItem(new FakeActor({ styleClass: 'dock-app-button' })));
    assertFalse(isStaticItem(new FakeActor({ styleClass: 'dock-separator', _isOverflowBtn: true })));
    assertFalse(isStaticItem(new FakeActor({ styleClass: null })));
});

test('getFixedSlots: centers include the box offset and are sorted', () => {
    const btns = [button(120, 40), button(0, 40), button(60, 40)];
    const slots = getFixedSlots({ boxActor: { x: 100, y: 0 } }, false, btns);
    assertDeepEqual(slots.centersByBtn, [240, 120, 180]);
    assertDeepEqual(slots.orderedSlots, [120, 180, 240]);
    assertDeepEqual(slots.orderToBtn, [1, 2, 0]);
    assertDeepEqual(slots.btnToOrder, [2, 0, 1]);
});

test('getFixedSlots: vertical docks use the y axis', () => {
    const btns = [button(0, 48, 0, 40), button(0, 48, 50, 40)];
    const slots = getFixedSlots({ boxActor: { x: 0, y: 200 } }, true, btns);
    assertDeepEqual(slots.centersByBtn, [220, 270]);
});

test('getFixedSlots: an icon that waits for layout keeps its last place', () => {
    const btns = [button(0, 40), waitingButton(50, 40), button(100, 40)];
    const slots = getFixedSlots({ boxActor: { x: 10, y: 0 } }, false, btns);
    assertDeepEqual(slots.centersByBtn, [30, 80, 130]);
    assertDeepEqual(slots.orderToBtn, [0, 1, 2]);
});

test('getFixedSlots: on a vertical dock too', () => {
    const btns = [button(0, 48, 0, 40), waitingButton(0, 48, 50, 40)];
    const slots = getFixedSlots({ boxActor: { x: 0, y: 200 } }, true, btns);
    assertDeepEqual(slots.centersByBtn, [220, 270]);
});

test('getFixedSlots: the cache outlasts an icon that waits for layout', () => {
    const dock = { boxActor: { x: 0, y: 0 } };
    const btns = [button(0, 40), button(50, 40)];
    const first = getFixedSlots(dock, false, btns);
    Object.assign(btns[1], waitingButton(50, 40));
    assertTrue(getFixedSlots(dock, false, btns) === first, 'cache reused:');
});

test('hasEveryPlace: not while an icon that was just shown waits for its first layout', () => {
    const dock = { boxActor: { x: 0, y: 0 } };
    // What Clutter answers for an actor that was never laid out.
    const shown = { ...waitingButton(0, 40), allocation: { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity } };
    const btns = [shown, button(50, 40)];
    assertFalse(hasEveryPlace(getFixedSlots(dock, true, btns)), 'vertical:');
    assertFalse(hasEveryPlace(getFixedSlots(dock, false, btns)), 'horizontal:');

    Object.assign(shown, button(0, 40));
    const slots = getFixedSlots(dock, false, btns);
    assertTrue(hasEveryPlace(slots), 'after the layout:');
    assertDeepEqual(slots.centersByBtn, [20, 70]);
});

test('getFixedSlots: reuses the cache until a button moves more than 2px', () => {
    const dock = { boxActor: { x: 0, y: 0 } };
    const btns = [button(0, 40), button(50, 40)];
    const first = getFixedSlots(dock, false, btns);
    btns[1].x += 2;
    assertTrue(getFixedSlots(dock, false, btns) === first, 'cache reused:');
    btns[1].x += 1;
    assertFalse(getFixedSlots(dock, false, btns) === first, 'cache rebuilt:');
});

test('getPanelSideActors: empty outside panel mode', () => withSettings({}, () => {
    assertDeepEqual(getPanelSideActors(new FakeActor()), { start: [], end: [] });
}));

test('isPointerWithinDockBounds: floating dock pads more toward the screen edge', () => withSettings({}, () => {
    const dock = { get_transformed_position: () => [500, 1000], get_transformed_size: () => [400, 80] };
    assertTrue(isPointerWithinDockBounds(dock, 700, 1040, false, true));
    assertTrue(isPointerWithinDockBounds(dock, 700, 994, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 700, 993, false, true));
    assertTrue(isPointerWithinDockBounds(dock, 700, 1105, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 700, 1106, false, true));
    assertTrue(isPointerWithinDockBounds(dock, 482, 1040, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 481, 1040, false, true));
}));

test('isPointerWithinDockBounds: background extends the floating bounds', () => withSettings({}, () => {
    const dock = {
        get_transformed_position: () => [500, 1000],
        get_transformed_size: () => [400, 80],
        bgActor: { get_transformed_position: () => [450, 990], get_transformed_size: () => [500, 90] },
    };
    assertTrue(isPointerWithinDockBounds(dock, 432, 1040, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 431, 1040, false, true));
}));

test('isPointerWithinDockBounds: panel mode reaches past the icon box by the zoom radius', () => withSettings({ 'full-width': true }, () => {
    const dock = { boxActor: new FakeActor({ x: 800, y: 1020, width: 320, height: 60 }) };
    assertTrue(isPointerWithinDockBounds(dock, 686, 1050, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 685, 1050, false, true));
    assertTrue(isPointerWithinDockBounds(dock, 1234, 1050, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 1235, 1050, false, true));
}));

test('isPointerWithinDockBounds: panel mode still reaches one icon past the box with no spread', () => withSettings({ 'full-width': true, 'hover-zoom-radius': 0 }, () => {
    const dock = { boxActor: new FakeActor({ x: 800, y: 1020, width: 320, height: 60 }) };
    assertTrue(isPointerWithinDockBounds(dock, 734, 1050, false, true));
    assertFalse(isPointerWithinDockBounds(dock, 733, 1050, false, true));
}));

test('getDockReachRect: the padded rectangle the pointer is tested against', () => withSettings({}, () => {
    const dock = { get_transformed_position: () => [500, 1000], get_transformed_size: () => [400, 80] };
    assertDeepEqual(getDockReachRect(dock, false, true), { left: 482, right: 918, top: 994, bottom: 1105 });
}));

test('getDockReachRect: a left dock pads more toward the screen edge on its left', () => withSettings({ 'dock-position': 'LEFT' }, () => {
    const dock = { get_transformed_position: () => [10, 300], get_transformed_size: () => [80, 400] };
    assertDeepEqual(getDockReachRect(dock, true, true), { left: -15, right: 96, top: 282, bottom: 718 });
}));

test('isPointerKnownAway: nothing is known before a reach is remembered', () => {
    assertFalse(isPointerKnownAway({}, 0, 0, 1000));
});

test('isPointerKnownAway: a pointer outside the remembered reach is away', () => {
    const dock = {};
    rememberAwayReach(dock, { left: 482, right: 918, top: 994, bottom: 1105 }, 1000);
    assertTrue(isPointerKnownAway(dock, 300, 200, 1001), 'far away');
    assertTrue(isPointerKnownAway(dock, 481, 1040, 1001), 'one pixel left of the reach');
    assertTrue(isPointerKnownAway(dock, 700, 993, 1001), 'one pixel above the reach');
});

test('isPointerKnownAway: a pointer inside the remembered reach is not known to be away', () => {
    const dock = {};
    rememberAwayReach(dock, { left: 482, right: 918, top: 994, bottom: 1105 }, 1000);
    assertFalse(isPointerKnownAway(dock, 482, 1040, 1001), 'on the left edge');
    assertFalse(isPointerKnownAway(dock, 700, 994, 1001), 'on the top edge');
    assertFalse(isPointerKnownAway(dock, 918, 1105, 1001), 'on the far corner');
});

test('isPointerKnownAway: the reach is trusted only for a short while', () => {
    const dock = {};
    rememberAwayReach(dock, { left: 482, right: 918, top: 994, bottom: 1105 }, 1000);
    assertTrue(isPointerKnownAway(dock, 300, 200, 1000 + AWAY_REACH_TTL_MS), 'still fresh');
    assertFalse(isPointerKnownAway(dock, 300, 200, 1001 + AWAY_REACH_TTL_MS), 'too old');
});

test('isPointerKnownAway: a clock that went backwards does not keep an old reach alive', () => {
    const dock = {};
    rememberAwayReach(dock, { left: 482, right: 918, top: 994, bottom: 1105 }, 1000);
    assertFalse(isPointerKnownAway(dock, 300, 200, 999));
});

test('isPointerKnownAway: a forgotten reach is not used', () => {
    const dock = {};
    rememberAwayReach(dock, { left: 482, right: 918, top: 994, bottom: 1105 }, 1000);
    forgetAwayReach(dock);
    assertFalse(isPointerKnownAway(dock, 300, 200, 1001));
});

test('isPointerInIconCorridor: floating docks have no corridor limit', () => withSettings({}, () => {
    assertTrue(isPointerInIconCorridor(new FakeActor(), 0, 0, false));
}));

test('isPointerInIconCorridor: full-width bar limits magnification to the icon cluster', () => withSettings({ 'full-width': true }, () => {
    const boxActor = new FakeActor({
        x: 800, width: 320,
        children: [new FakeActor({ x: 810, width: 50 }), new FakeActor({ x: 870, width: 50 })],
    });
    const dock = new FakeActor({ boxActor });
    assertTrue(isPointerInIconCorridor(dock, 785, 0, false));
    assertFalse(isPointerInIconCorridor(dock, 784, 0, false));
    assertTrue(isPointerInIconCorridor(dock, 1135, 0, false));
    assertFalse(isPointerInIconCorridor(dock, 1136, 0, false));
}));

test('isPointerInIconCorridor: children sticking out widen the corridor', () => withSettings({ 'full-width': true }, () => {
    const boxActor = new FakeActor({
        x: 800, width: 320,
        children: [new FakeActor({ x: 1140, width: 50 }), new FakeActor({ x: 1300, width: 50, visible: false })],
    });
    const dock = new FakeActor({ boxActor });
    assertTrue(isPointerInIconCorridor(dock, 1194, 0, false));
    assertFalse(isPointerInIconCorridor(dock, 1195, 0, false));
}));

test('getZoomTextureSize: loads at twice the peak size while that is cheap', () => {
    assertEqual(getZoomTextureSize(46, 1.8), 166, 'Tare default, 46 px at zoom 1.4');
    assertEqual(getZoomTextureSize(32, 3.0), 192, 'schema default, 32 px at zoom 2.0');
});

test('getZoomTextureSize: stops the extra detail at 256 px', () => {
    assertEqual(getZoomTextureSize(64, 3.0), 256, '64 px at zoom 2.0');
});

test('getZoomTextureSize: never loads below the peak size', () => {
    assertEqual(getZoomTextureSize(128, 5.0), 640, '128 px at zoom 3.0');
});
