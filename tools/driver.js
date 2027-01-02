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
 *   hold:NAME                press a key and keep it down, for a drag with Ctrl
 *   free:NAME                let it go
 *   type:TEXT                type a text, one character after the other
 *   click:left|middle|right  press and release a pointer button
 *   press:left|middle|right  press a pointer button and keep it down
 *   release:left|middle|right  let it go. Keep a drag in one call: press, the moves,
 *                            release. A press in one call with its release in the
 *                            next did not work.
 *   scroll:STEPS             turn the wheel that many notches, down, or up with a minus
 *   sleep:MS                 wait
 *   until:FILE               wait until this file is there, at most a minute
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
const TYPE_GAP_MS = 60;
const SCROLL_GAP_MS = 60;
const UNTIL_MAX_MS = 60000;
const UNTIL_STEP_MS = 50;

const KEYSYMS = {
    Super_L: 0xffeb,
    Alt_L: 0xffe9,
    Control_L: 0xffe3,
    Shift_L: 0xffe1,
    BackSpace: 0xff08,
    Left: 0xff51,
    Right: 0xff53,
    F10: 0xffc7,
    F11: 0xffc8,
    Tab: 0xff09,
    space: 0x20,
    Escape: 0xff1b,
    h: 0x68,
    z: 0x7a,
    1: 0x31,
    F4: 0xffc1,
    F8: 0xffc5,
    Up: 0xff52,
    Down: 0xff54,
    Return: 0xff0d,
};

// Linux input event codes.
const BUTTONS = { left: 0x110, right: 0x111, middle: 0x112 };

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

/** The key that gives a character: its own code in Latin-1, and its Unicode number beyond. */
function keysymOf(character) {
    const code = character.codePointAt(0);
    return code < 0x100 ? code : 0x01000000 + code;
}

function named(table, name, action) {
    if (!(name in table)) throw new Error(`unknown name "${name}" in "${action}"`);
    return table[name];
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
        const colon = action.indexOf(':');
        const name = colon < 0 ? action : action.slice(0, colon);
        const args = colon < 0 ? '' : action.slice(colon + 1);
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
            const keysyms = args.split('+').map(keyName => named(KEYSYMS, keyName, action));
            for (const keysym of keysyms) key(keysym, true);
            sleepMs(30);
            for (const keysym of keysyms.reverse()) key(keysym, false);
        } else if (name === 'hold' || name === 'free') {
            key(named(KEYSYMS, args, action), name === 'hold');
        } else if (name === 'type') {
            for (const character of args) {
                key(keysymOf(character), true);
                key(keysymOf(character), false);
                sleepMs(TYPE_GAP_MS);
            }
        } else if (name === 'click') {
            const code = named(BUTTONS, args, action);
            button(code, true);
            sleepMs(30);
            button(code, false);
        } else if (name === 'press' || name === 'release') {
            button(named(BUTTONS, args, action), name === 'press');
        } else if (name === 'scroll') {
            const [steps] = numbers(args, 1, action);
            for (let i = 0; i < Math.abs(steps); i++) {
                session('NotifyPointerAxisDiscrete', new GLib.Variant('(ui)', [0, Math.sign(steps)]));
                sleepMs(SCROLL_GAP_MS);
            }
        } else if (name === 'sleep') {
            sleepMs(numbers(args, 1, action)[0]);
        } else if (name === 'until') {
            for (let ms = 0; !GLib.file_test(args, GLib.FileTest.EXISTS); ms += UNTIL_STEP_MS) {
                if (ms >= UNTIL_MAX_MS) throw new Error(`${args} did not appear`);
                sleepMs(UNTIL_STEP_MS);
            }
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
