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

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import { Perf, answerPerfRequest } from './Perf.js';


const ENV_SWITCH = 'TARE_DOCK_PERF';
const DIR_NAME = 'tare-dock-perf';
const REQUEST_FILE = 'request';
const REPLY_FILE = 'reply';
const SCREENSHOT_REQUEST = /^(\S+) screenshot (\/\S+\.png)\s*$/;

let monitor = null;

/**
 * Turns the counters on when the shell was started with TARE_DOCK_PERF=1.
 *
 * tools/perf/measure.sh then asks for the numbers by writing "<id> snapshot"
 * or "<id> reset" to $XDG_RUNTIME_DIR/tare-dock-perf/request; the answer lands
 * in the file "reply" next to it. "<id> screenshot <file.png>" saves a picture
 * of the whole screen, so a scenario can be looked at. The directory is only
 * readable by the user, and nothing is watched or written unless the switch is set.
 */
export function startPerfDump() {
    if (GLib.getenv(ENV_SWITCH) !== '1' || monitor) return;

    const dirPath = GLib.build_filenamev([GLib.get_user_runtime_dir(), DIR_NAME]);
    GLib.mkdir_with_parents(dirPath, 0o700);
    const request = Gio.File.new_for_path(GLib.build_filenamev([dirPath, REQUEST_FILE]));
    const reply = Gio.File.new_for_path(GLib.build_filenamev([dirPath, REPLY_FILE]));

    Perf.enable(() => GLib.get_monotonic_time());

    monitor = request.monitor_file(Gio.FileMonitorFlags.NONE, null);
    monitor.connect('changed', (_monitor, _file, _other, eventType) => {
        if (eventType !== Gio.FileMonitorEvent.CHANGES_DONE_HINT) return;
        try {
            const [, bytes] = request.load_contents(null);
            const text = new TextDecoder().decode(bytes);
            const shot = SCREENSHOT_REQUEST.exec(text);
            if (shot) {
                saveScreenshot(shot[2], isSaved => writeReply(reply, JSON.stringify({ id: shot[1], screenshot: isSaved })));
                return;
            }

            const answer = answerPerfRequest(text);
            if (answer !== null) writeReply(reply, answer);
        } catch (e) {
            console.warn(`tare-dock perf: could not answer a request: ${e.message}`);
        }
    });
}

function writeReply(reply, answer) {
    reply.replace_contents(answer, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
}

function saveScreenshot(path, done) {
    const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    new Shell.Screenshot().screenshot(false, stream, (screenshot, result) => {
        let isSaved = false;
        try {
            [isSaved] = screenshot.screenshot_finish(result);
            stream.close(null);
        } catch (e) {
            console.warn(`tare-dock perf: could not save a screenshot: ${e.message}`);
        }
        done(isSaved);
    });
}

export function stopPerfDump() {
    if (!monitor) return;
    monitor.cancel();
    monitor = null;
    Perf.disable();
}
