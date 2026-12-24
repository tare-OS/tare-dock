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
import { holdEffects, releaseEffects } from '../src/ui/effects/HeldEffects.js';


// Tells its listeners when it is switched, like a Clutter effect.
class FakeEffect {
    constructor(enabled = true) {
        this._enabled = enabled;
        this._listeners = new Map();
        this.actor = {};
    }

    get enabled() {
        return this._enabled;
    }

    set enabled(value) {
        if (this._enabled === value) return;
        this._enabled = value;
        for (const listener of [...this._listeners.values()]) listener();
    }

    connect(_signal, listener) {
        this._listeners.set(this._listeners.size + 1, listener);
        return this._listeners.size;
    }

    disconnect(id) {
        this._listeners.delete(id);
    }

    get_actor() {
        return this.actor;
    }
}

test('HeldEffects: an effect is off while held and back on afterwards', () => {
    const effect = new FakeEffect();
    const taken = holdEffects([effect]);
    assertFalse(effect.enabled, 'while held');
    releaseEffects(taken);
    assertTrue(effect.enabled, 'afterwards');
    assertEqual(effect._listeners.size, 0, 'listeners left behind');
});

test('HeldEffects: an effect its owner turns on stays off while held', () => {
    const effect = new FakeEffect();
    const taken = holdEffects([effect]);
    effect.enabled = true;
    assertFalse(effect.enabled, 'while held');
    releaseEffects(taken);
    assertTrue(effect.enabled, 'afterwards');
});

test('HeldEffects: with two overlapping holders the effect returns after the last one', () => {
    const effect = new FakeEffect();
    const first = holdEffects([effect]);
    const second = holdEffects([effect]);
    releaseEffects(first);
    assertFalse(effect.enabled, 'second holder still there');
    releaseEffects(second);
    assertTrue(effect.enabled, 'both gone');
});

test('HeldEffects: an effect that was off stays off', () => {
    const effect = new FakeEffect(false);
    releaseEffects(holdEffects([effect]));
    assertFalse(effect.enabled);
});

test('HeldEffects: an effect taken off its window is not switched on again', () => {
    const effect = new FakeEffect();
    const taken = holdEffects([effect]);
    effect.actor = null;
    releaseEffects(taken);
    assertFalse(effect.enabled);
});
