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
 * Sends pointer and keyboard input to the shell of the current D-Bus session
 * through Mutter's remote desktop interface. measure.sh runs it inside the
 * isolated test session, never against the desktop you are working in.
 *
 *   gjs -m driver.js <action>...
 *
 *   home                     park the pointer in the top-left corner of the
 *                            first monitor, from any monitor
 *   move:DX,DY               move the pointer by DX,DY pixels
 *   sweep:DX,DY,STEPS,MS     move by DX,DY in STEPS steps, MS apart
 *   key:NAME[+NAME...]       press the keys in order, release them in reverse
 *   click:left|right         press and release a pointer button
 *   press:left|right         press a pointer button and keep it down
 *   release:left|right       let it go. Keep a drag in one call: press, the moves,
 *                            release. A press in one call with its release in the
 *                            next did not work.
 *   sleep:MS                 wait
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';


const BUS_NAME = 'org.gnome.Mutter.RemoteDesktop';
const MANAGER_PATH = '/org/gnome/Mutter/RemoteDesktop';
const SESSION_IFACE = 'org.gnome.Mutter.RemoteDesktop.Session';
// One far jump stops at the edge of the monitor the pointer is on, so the way
// home is walked in steps shorter than a monitor, one direction at a time.
const HOME_STEP_PX = 1000;
const HOME_STEPS = 12;

const KEYSYMS = {
    Super_L: 0xffeb,
    Alt_L: 0xffe9,
    Tab: 0xff09,
    Escape: 0xff1b,
    h: 0x68,
    z: 0x7a,
    1: 0x31,
    F8: 0xffc5,
    Up: 0xff52,
    Down: 0xff54,
    Return: 0xff0d,
};

// Linux input event codes.
const BUTTONS = { left: 0x110, right: 0x111 };

const bus = Gio.DBus.session;

function call(path, iface, method, params = null) {
    return bus.call_sync(BUS_NAME, path, iface, method, params, null, Gio.DBusCallFlags.NONE, 5000, null);
}

function sleepMs(ms) {
    GLib.usleep(ms * 1000);
}

function numbers(text, count, action) {
    const parts = text.split(',').map(Number);
    if (parts.length !== count || parts.some(Number.isNaN))
        throw new Error(`bad arguments in "${action}"`);
    return parts;
}

const [sessionPath] = call(MANAGER_PATH, BUS_NAME, 'CreateSession').deepUnpack();
const session = (method, params = null) => call(sessionPath, SESSION_IFACE, method, params);
const moveBy = (dx, dy) => session('NotifyPointerMotionRelative', new GLib.Variant('(dd)', [dx, dy]));
const key = (keysym, isPressed) => session('NotifyKeyboardKeysym', new GLib.Variant('(ub)', [keysym, isPressed]));
const button = (code, isPressed) => session('NotifyPointerButton', new GLib.Variant('(ib)', [code, isPressed]));

let exitCode = 0;
session('Start');
try {
    for (const action of ARGV) {
        const [name, args = ''] = action.split(':');
        if (name === 'home') {
            for (let i = 0; i < HOME_STEPS; i++) {
                moveBy(-HOME_STEP_PX, 0);
                moveBy(0, -HOME_STEP_PX);
            }
        } else if (name === 'move') {
            const [dx, dy] = numbers(args, 2, action);
            moveBy(dx, dy);
        } else if (name === 'sweep') {
            const [dx, dy, steps, ms] = numbers(args, 4, action);
            for (let i = 0; i < steps; i++) {
                moveBy(dx / steps, dy / steps);
                sleepMs(ms);
            }
        } else if (name === 'key') {
            const keysyms = args.split('+').map(keyName => {
                if (!(keyName in KEYSYMS)) throw new Error(`unknown key "${keyName}" in "${action}"`);
                return KEYSYMS[keyName];
            });
            for (const keysym of keysyms) key(keysym, true);
            sleepMs(30);
            for (const keysym of keysyms.reverse()) key(keysym, false);
        } else if (name === 'click') {
            if (!(args in BUTTONS)) throw new Error(`unknown button in "${action}"`);
            button(BUTTONS[args], true);
            sleepMs(30);
            button(BUTTONS[args], false);
        } else if (name === 'press' || name === 'release') {
            if (!(args in BUTTONS)) throw new Error(`unknown button in "${action}"`);
            button(BUTTONS[args], name === 'press');
        } else if (name === 'sleep') {
            sleepMs(numbers(args, 1, action)[0]);
        } else {
            throw new Error(`unknown action "${action}"`);
        }
    }
} catch (e) {
    printerr(`driver: ${e.message}`);
    exitCode = 1;
} finally {
    session('Stop');
}
System.exit(exitCode);
