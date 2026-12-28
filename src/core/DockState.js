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


// What one dock remembers between events and frames: where the pointer is, what the hover
// zoom is doing, the preview it shows, and the few things the dock tells the zoom about
// itself. One object for each dock, kept here and not on the dock's actor.
//
// Nothing here needs GNOME Shell, so the arithmetic that reads it stays testable without one.
//
// Every field is listed below and starts unset. The object takes no other field: a name
// that is not in the list fails where it is written, and "tests/lint-state.js" finds one
// that is only read.

function createDockState() {
    return Object.seal({
        // ---- The pointer and the mouse buttons
        pointerState: undefined,        // { x, y, t, smoothVx, smoothVy } of the last frame
        prevPointerPos: undefined,
        isPointerAway: undefined,       // the pointer is known to be out of the dock's reach
        awayReach: undefined,           // the reach it was last measured against, and when
        awayReachAt: undefined,
        motionPending: undefined,       // a pointer motion waits for the next frame
        motionX: undefined,
        motionY: undefined,
        globalPressX: undefined,        // where the button went down
        globalPressY: undefined,
        pressStartedOnDock: undefined,
        lastIconClickTime: undefined,   // ms; the dock holds back a rebuild right after a click

        // ---- The zoom's frame loop
        ticker: undefined,
        tickSettings: undefined,
        tickVertical: undefined,
        needsFrames: undefined,         // the last frame left something still moving
        buffers: undefined,             // arrays the frame reuses, see createSceneBuffers()
        timers: undefined,              // owner of every timeout below
        leaveCheckId: undefined,
        postClickTimerId: undefined,
        suppressTimerId: undefined,
        suppressZoom: undefined,        // something asked the zoom to stand still
        pauseReasons: undefined,        // Set of who asked

        // ---- What the zoom shows
        isZoomActive: undefined,
        isResetting: undefined,         // the icons are easing back to rest
        isResetDone: undefined,
        clusterShift: undefined,
        gapSpread: undefined,
        gapSpreadTarget: undefined,     // the gap an app dragged from the app grid opens
        fixedSlots: undefined,          // where the icons rest, measured once for a hover
        structureChanged: undefined,    // icons were added, removed or moved: measure again

        // ---- What the dock tells the zoom about itself
        cachedW: undefined,
        cachedH: undefined,
        isFullWidth: undefined,
        flipAnimating: undefined,       // icons are sliding to new places
        launchingApp: undefined,

        // ---- Dragging
        isDragging: undefined,
        isExternalDragging: undefined,  // an app from the app grid is over the dock
        dragTicker: undefined,

        // ---- The label and the window preview above an icon
        tooltip: undefined,             // the actors
        tooltipBox: undefined,
        tooltipBg: undefined,
        tooltipBlur: undefined,
        tooltipBgCss: undefined,        // its colours, from the dock's theme
        tooltipFgColor: undefined,
        tooltipAppId: undefined,        // what it shows now
        tooltipHoveredIndex: undefined,
        tooltipReady: undefined,
        tooltipBridgeActive: undefined, // the pointer is crossing from the icon to the preview
        tooltipDestroyHooked: undefined,
        tooltipTicker: undefined,
        tooltipDelayId: undefined,
        tooltipWatchId: undefined,
        tooltipLeaveIdleId: undefined,
        lastTooltipState: undefined,    // what it was last drawn for, and how large
        lastTooltipW: undefined,
        lastTooltipH: undefined,
        peekManager: undefined,
    });
}

const states = new WeakMap();

/** The names of every field a dock's state has. */
export const DOCK_STATE_FIELDS = Object.freeze(Object.keys(createDockState()));

/**
 * The state of a dock, by its actor. The first call for a dock makes it, and it lasts as long
 * as the actor does. Gives undefined when there is no dock.
 */
export function dockState(dockActor) {
    let state = states.get(dockActor);
    if (state === undefined && dockActor !== null && typeof dockActor === 'object') {
        state = createDockState();
        states.set(dockActor, state);
    }
    return state;
}
