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


import { test, assertEqual, assertTrue, assertFalse } from './lib/assert.js';
import { fadeOutOnce } from '../src/ui/magnifier/TooltipFade.js';

const HOOKS = { duration: 180, mode: 'EASE_IN_QUAD' };

// The shell's ease() stops the animation it replaces before it starts the new
// one, and calls onStopped at once when there is nothing left to animate.
function createShellLikeActor(opacity = 255) {
    const easeCalls = [];
    let running = null;
    const stop = isFinished => {
        const stopped = running;
        running = null;
        if (stopped && stopped.onStopped) stopped.onStopped(isFinished);
    };
    const actor = {
        opacity,
        remove_all_transitions() {
            stop(false);
        },
        ease(props) {
            stop(false);
            easeCalls.push(props);
            if (actor.opacity === props.opacity) {
                if (props.onStopped) props.onStopped(true);
                return;
            }
            running = props;
        },
        finish() {
            actor.opacity = running.opacity;
            stop(true);
        },
    };
    return { actor, easeCalls };
}

test('fade: the first call starts the fade to nothing', () => {
    const { actor, easeCalls } = createShellLikeActor();
    assertTrue(fadeOutOnce(actor, HOOKS), 'started');
    assertEqual(easeCalls.length, 1, 'ease calls');
    assertEqual(easeCalls[0].opacity, 0, 'target opacity');
    assertEqual(easeCalls[0].duration, 180, 'duration');
});

test('fade: a call while the fade runs does not start it again', () => {
    const { actor, easeCalls } = createShellLikeActor();
    fadeOutOnce(actor, HOOKS);
    assertFalse(fadeOutOnce(actor, HOOKS), 'second call');
    assertFalse(fadeOutOnce(actor, HOOKS), 'third call');
    assertEqual(easeCalls.length, 1, 'ease calls');
});

test('fade: onDone runs once, when the fade has ended', () => {
    const { actor } = createShellLikeActor();
    let done = 0;
    fadeOutOnce(actor, { ...HOOKS, onDone: () => { done++; } });
    fadeOutOnce(actor, { ...HOOKS, onDone: () => { done++; } });
    assertEqual(done, 0, 'not before the end');
    actor.finish();
    assertEqual(done, 1, 'at the end');
});

test('fade: a fade that was cut short runs no onDone and lets a new fade start', () => {
    const { actor, easeCalls } = createShellLikeActor();
    let done = 0;
    fadeOutOnce(actor, { ...HOOKS, onDone: () => { done++; } });
    // Showing the preview again does this.
    actor.remove_all_transitions();
    assertEqual(done, 0, 'onDone calls');
    assertTrue(fadeOutOnce(actor, HOOKS), 'a new fade starts');
    assertEqual(easeCalls.length, 2, 'ease calls');
});

test('fade: a new fade can start after one has ended', () => {
    const { actor, easeCalls } = createShellLikeActor();
    fadeOutOnce(actor, HOOKS);
    actor.finish();
    actor.opacity = 255;
    assertTrue(fadeOutOnce(actor, HOOKS), 'second fade');
    assertEqual(easeCalls.length, 2, 'ease calls');
});

test('fade: nothing to fade runs onDone at once and leaves no fade marked as running', () => {
    const { actor } = createShellLikeActor(0);
    let done = 0;
    assertTrue(fadeOutOnce(actor, { ...HOOKS, onDone: () => { done++; } }), 'the call went through');
    assertEqual(done, 1, 'onDone calls');
    assertFalse(actor._isFadingOut, 'flag not left set');
});
