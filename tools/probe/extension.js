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

/**
 * A second extension that tools/measure.sh loads next to the dock for the scenarios that
 * ask for it. It writes down what the dock shows, value by value, so that two versions of
 * the dock can be compared exactly. It is never packed or installed.
 *
 * It answers requests the way the dock's own counters do: measure.sh writes one line to
 * $XDG_RUNTIME_DIR/tare-dock-probe/request and reads the answer from "reply" next to it.
 *
 *   <id> frames <out.json> <x0>,<y0> <x1>,<y1> <steps> <ms> <hold>
 *       Plays zoom frames into the dock as if the pointer went from one point to the
 *       other in <steps> frames <ms> apart, stayed for <hold> more frames, and then left
 *       for the middle of the screen. The frames carry their own clock and run without a
 *       pause, so the same dock gives the same numbers every time. What the dock shows
 *       after each frame goes to <out.json>.
 *
 *   <id> scene <out.json>
 *       Lets the dock finish its zoom under the pointer, then writes what it shows, with
 *       its tooltip.
 *
 *   <id> show-apps
 *       Opens the app grid.
 *
 *   <id> grid-app
 *       Answers with the middle of the first icon in the app grid whose app is not on the
 *       dock, as { x, y, app }: something to drag there.
 *
 *   <id> watch-dock
 *       Starts writing down where the dock's background is in every frame that is painted.
 *
 *   <id> drop-result <label>
 *       Stops that, and answers with what the background did from the frame in which the
 *       dock got one icon more: { dip, jump, frames }, see "dropFrames.js". The two numbers
 *       are also added to the dock's counters, as drop.<label>.bg.dip.px and
 *       drop.<label>.bg.jump.px, so that they are saved with the run.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

import { measureDrop } from './dropFrames.js';


const DOCK_UUID = 'tare-dock@tare-os';
const DIR_NAME = 'tare-dock-probe';
const FRAMES_REQUEST = /^(\S+) frames (\/\S+\.json) (-?\d+),(-?\d+) (-?\d+),(-?\d+) (\d+) (\d+) (\d+)\s*$/;
const SCENE_REQUEST = /^(\S+) scene (\/\S+\.json)\s*$/;
const PLAIN_REQUEST = /^(\S+) (show-apps|grid-app|watch-dock)\s*$/;
const DROP_RESULT_REQUEST = /^(\S+) drop-result ([a-z]+)\s*$/;

// The scripted clock starts later than any real one. The dock limits the time between two
// frames to 60 ms, so a frame from the real clock on either side of a script counts the same
// in every run.
const SCRIPT_START_MS = 4e12;

const POSE_FRAMES = 120;
const POSE_FRAME_MS = 16;
const POSE_SETTLE_MS = 400;

// The shell lays the screen out before every frame it draws. Scripted frames run without a
// pause, so this does it for them. A zoomed icon gets a sharper picture, and until it is laid
// out again the dock reads it as standing at the dock's start: the zoom then leaves the
// pointer, and once the last icon is zoomed too the dock drops every frame that follows.
function layOut(buttons) {
    for (const button of buttons) button.get_allocation_box();
}

function isVerticalDock(dockUI) {
    return dockUI.dockPosition === 'LEFT' || dockUI.dockPosition === 'RIGHT';
}

function rectOf(actor) {
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    return [x, y, width, height];
}

/** Every value a zoom frame may change on one icon, then four more for each indicator under it. */
function readButton(button) {
    const values = [
        button.scale_x, button.scale_y,
        button.translation_x, button.translation_y,
        button.rotation_angle_x, button.rotation_angle_y, button.rotation_angle_z,
        button._gapOffset ?? 0,
        button._crispHiRes ? 1 : 0,
    ];
    const box = button.get_child?.();
    for (const child of box?.get_children?.() ?? []) {
        if (child._isIndicator) values.push(child.scale_x, child.scale_y, child.translation_x, child.translation_y);
    }
    return values;
}

function readTooltip(dock, dockState) {
    const state = dockState(dock);
    const tooltip = state.tooltip;
    if (!tooltip || !tooltip.visible) return null;
    return { rect: rectOf(tooltip), opacity: tooltip.opacity, arrow: state.tooltipBg?._arrowCenter ?? null };
}

function readScene(dockUI, getDockButtons, dockState) {
    const dock = dockUI.actor;
    const state = dockState(dock);
    const background = dock.bgActor;
    return {
        dock: {
            clusterShift: state.clusterShift ?? 0,
            gapSpread: state.gapSpread ?? 0,
            isZoomActive: Boolean(state.isZoomActive),
            needsFrames: Boolean(state.needsFrames),
            isResetting: Boolean(state.isResetting),
            hoveredIndex: state.tooltipHoveredIndex ?? -1,
        },
        background: background ? [background.x, background.y, background.width, background.height] : null,
        buttons: getDockButtons(dock).map(readButton),
    };
}

/**
 * Parts of the screen that change by themselves, for whoever compares two pictures of it: the
 * clock, and the status icons, which follow the machine's Bluetooth, network and battery.
 */
function changingRects() {
    return Object.entries(Main.panel.statusArea)
        .filter(([name, item]) => name !== 'activities' && item.container?.mapped)
        .map(([, item]) => rectOf(item.container));
}

export default class TareDockProbe extends Extension {
    enable() {
        const dirPath = GLib.build_filenamev([GLib.get_user_runtime_dir(), DIR_NAME]);
        GLib.mkdir_with_parents(dirPath, 0o700);
        const request = Gio.File.new_for_path(GLib.build_filenamev([dirPath, 'request']));
        this._reply = Gio.File.new_for_path(GLib.build_filenamev([dirPath, 'reply']));

        this._monitor = request.monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._monitor.connect('changed', (_monitor, _file, _other, eventType) => {
            if (eventType !== Gio.FileMonitorEvent.CHANGES_DONE_HINT) return;
            const text = new TextDecoder().decode(request.load_contents(null)[1]);
            const id = text.split(' ')[0];
            this._answer(text)
                .then(answer => this._write({ id, ...answer }))
                .catch(e => this._write({ id, error: e.message }));
        });
    }

    disable() {
        this._stopWatching();
        this._monitor?.cancel();
        this._monitor = null;
        this._reply = null;
    }

    _write(answer) {
        this._reply?.replace_contents(JSON.stringify(answer), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    }

    async _answer(text) {
        const frames = FRAMES_REQUEST.exec(text);
        if (frames) {
            const [, , out, x0, y0, x1, y1, steps, stepMs, hold] = frames;
            return this._playFrames(out, [Number(x0), Number(y0)], [Number(x1), Number(y1)], Number(steps), Number(stepMs), Number(hold));
        }
        const scene = SCENE_REQUEST.exec(text);
        if (scene) return this._saveScene(scene[2]);
        const plain = PLAIN_REQUEST.exec(text);
        if (plain && plain[2] === 'show-apps') return this._showApps();
        if (plain && plain[2] === 'grid-app') return this._gridApp();
        if (plain && plain[2] === 'watch-dock') return this._watchDock();
        const dropResult = DROP_RESULT_REQUEST.exec(text);
        if (dropResult) return this._dropResult(dropResult[2]);
        throw new Error(`the probe does not know this request: ${text.trim()}`);
    }

    /** The dock's own copy of one of its files. Loading it by the address the shell used gives the copy that is running. */
    async _dockFile(path) {
        const dock = Main.extensionManager.lookup(DOCK_UUID);
        if (!dock) throw new Error('the dock is not loaded');
        return import(dock.dir.resolve_relative_path(path).get_uri());
    }

    async _firstDock() {
        const { Perf } = await this._dockFile('src/core/Perf.js');
        // measure.sh turns the counters on in the running dock. A copy that has them off is a second copy.
        if (!Perf.enabled) throw new Error("the probe loaded a second copy of the dock's code");

        const docks = Main.extensionManager.lookup(DOCK_UUID)?.stateObj?._monitorController?.docks ?? [];
        if (docks.length === 0) throw new Error('the dock has not built a dock yet');
        return docks[0];
    }

    async _playFrames(out, from, to, steps, stepMs, hold) {
        const dockUI = await this._firstDock();
        const { applyRealtimeFrame } = await this._dockFile('src/ui/magnifier/MagnifierFrameEngine.js');
        const { getDockButtons } = await this._dockFile('src/ui/magnifier/MagnifierMath.js');
        const { dockState } = await this._dockFile('src/core/DockState.js');

        const isVertical = isVerticalDock(dockUI);
        const frames = [];
        for (let index = 0; index < steps + hold; index++) {
            const progress = steps > 1 ? Math.min(1, index / (steps - 1)) : 1;
            const x = from[0] + (to[0] - from[0]) * progress;
            const y = from[1] + (to[1] - from[1]) * progress;
            layOut(getDockButtons(dockUI.actor));
            applyRealtimeFrame(dockUI.actor, x, y, isVertical, dockUI.settings, SCRIPT_START_MS + index * stepMs);
            frames.push({ x, y, ...readScene(dockUI, getDockButtons, dockState) });
        }

        // One more frame from the middle of the screen, which no dock reaches: the dock starts
        // its way back to rest, as it does when the pointer leaves. The next script starts from there.
        const x = global.stage.width / 2;
        const y = global.stage.height / 2;
        layOut(getDockButtons(dockUI.actor));
        applyRealtimeFrame(dockUI.actor, x, y, isVertical, dockUI.settings, SCRIPT_START_MS + (steps + hold) * stepMs);
        frames.push({ x, y, ...readScene(dockUI, getDockButtons, dockState) });

        GLib.file_set_contents(out, JSON.stringify({ dockRect: rectOf(dockUI.actor), frames }));
        return { frames: frames.length };
    }

    async _saveScene(out) {
        const dockUI = await this._firstDock();
        const { applyRealtimeFrame } = await this._dockFile('src/ui/magnifier/MagnifierFrameEngine.js');
        const { getDockButtons } = await this._dockFile('src/ui/magnifier/MagnifierMath.js');
        const { dockState } = await this._dockFile('src/core/DockState.js');

        // The dock stops animating a little short of where it is going, and how short depends on
        // the frames it happened to get. Scripted frames under the pointer take it all the way,
        // so the same pose gives the same numbers and the same picture in every run.
        const [x, y] = global.get_pointer();
        const isVertical = isVerticalDock(dockUI);
        for (let index = 0; index < POSE_FRAMES; index++) {
            layOut(getDockButtons(dockUI.actor));
            applyRealtimeFrame(dockUI.actor, x, y, isVertical, dockUI.settings, SCRIPT_START_MS + index * POSE_FRAME_MS);
        }
        // Time for the tooltip to follow its icon and for the screen to be drawn.
        await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, POSE_SETTLE_MS, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));

        const scene = readScene(dockUI, getDockButtons, dockState);
        scene.tooltip = readTooltip(dockUI.actor, dockState);
        scene.dockRect = rectOf(dockUI.actor);
        scene.ignore = changingRects();

        GLib.file_set_contents(out, JSON.stringify(scene));
        return { scene: true };
    }

    _showApps() {
        Main.overview.showApps();
        return { shown: true };
    }

    async _gridApp() {
        const dockUI = await this._firstDock();
        const monitor = Main.layoutManager.primaryMonitor;
        for (const icon of Main.overview._overview.controls.appDisplay.getAllItems()) {
            // A folder has no app, and an icon of another page is beside the screen.
            if (!icon.app || !icon.mapped || dockUI.appManager.hasApp(icon.app)) continue;
            const [left, top, width, height] = rectOf(icon);
            const x = Math.round(left + width / 2);
            const y = Math.round(top + height / 2);
            const isOnScreen = x >= monitor.x && x < monitor.x + monitor.width &&
                y >= monitor.y && y < monitor.y + monitor.height;
            if (isOnScreen) return { x, y, app: icon.app.get_id() };
        }
        throw new Error('the app grid shows no app that is not on the dock');
    }

    async _watchDock() {
        const dockUI = await this._firstDock();
        this._stopWatching();

        const axis = isVerticalDock(dockUI) ? 1 : 0;
        const frames = [];
        const paintId = global.stage.connect('after-paint', () => {
            if (!dockUI.bgActor?.get_stage() || !dockUI.boxActor) return;
            const rect = rectOf(dockUI.bgActor);
            frames.push({ start: rect[axis], length: rect[axis + 2], icons: dockUI.boxActor.get_n_children() });
        });
        this._watching = { frames, paintId };
        return { watching: true };
    }

    _stopWatching() {
        if (this._watching) global.stage.disconnect(this._watching.paintId);
        this._watching = null;
    }

    async _dropResult(label) {
        if (!this._watching) throw new Error('nothing is being watched: ask for watch-dock before the drop');
        const { frames } = this._watching;
        this._stopWatching();

        const result = measureDrop(frames);
        if (!result) throw new Error(`the dock got no new icon in the ${frames.length} frames that were watched`);

        const { Perf } = await this._dockFile('src/core/Perf.js');
        Perf.count(`drop.${label}.bg.dip.px`, result.dip);
        Perf.count(`drop.${label}.bg.jump.px`, result.jump);
        return result;
    }
}
