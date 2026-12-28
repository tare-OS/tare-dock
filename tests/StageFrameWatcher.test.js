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


import { test, assertEqual } from './lib/assert.js';
import { StageFrameWatcher } from '../src/core/StageFrameWatcher.js';


// Tells its listeners about every update, like the shell's stage does after each frame.
class FakeStage {
    constructor() {
        this.listeners = [];
    }

    connectObject(signal, callback, owner) {
        if (signal !== 'after-update') throw new Error(`unexpected signal '${signal}'`);
        this.listeners.push({ callback, owner });
    }

    disconnectObject(owner) {
        this.listeners = this.listeners.filter(listener => listener.owner !== owner);
    }

    update() {
        for (const { callback } of [...this.listeners]) callback();
    }
}

function countingWatcher(stage, keepGoing = () => true) {
    const calls = { count: 0 };
    const watcher = new StageFrameWatcher(() => {
        calls.count++;
        return keepGoing(calls.count);
    }, stage);
    return { watcher, calls };
}

test('StageFrameWatcher: nothing is called before it is started', () => {
    const stage = new FakeStage();
    const { calls } = countingWatcher(stage);
    stage.update();
    assertEqual(calls.count, 0);
});

test('StageFrameWatcher: the callback runs once for every stage update', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage);
    watcher.start();
    stage.update();
    stage.update();
    stage.update();
    assertEqual(calls.count, 3);
});

test('StageFrameWatcher: starting twice still calls once per update', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage);
    watcher.start();
    watcher.start();
    stage.update();
    assertEqual(calls.count, 1);
});

test('StageFrameWatcher: it stops listening when the callback returns false', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage, count => count < 2);
    watcher.start();
    stage.update();
    stage.update();
    stage.update();
    assertEqual(calls.count, 2, 'calls');
    assertEqual(stage.listeners.length, 0, 'listeners left');
});

test('StageFrameWatcher: it can be started again after it stopped', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage);
    watcher.start();
    watcher.stop();
    stage.update();
    assertEqual(calls.count, 0, 'while stopped');
    watcher.start();
    stage.update();
    assertEqual(calls.count, 1, 'after the second start');
});

test('StageFrameWatcher: setCallback changes what the next update calls', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage);
    let replaced = 0;
    watcher.start();
    watcher.setCallback(() => {
        replaced++;
        return true;
    });
    stage.update();
    assertEqual(calls.count, 0, 'old callback');
    assertEqual(replaced, 1, 'new callback');
});

test('StageFrameWatcher: destroy stops listening', () => {
    const stage = new FakeStage();
    const { watcher, calls } = countingWatcher(stage);
    watcher.start();
    watcher.destroy();
    stage.update();
    assertEqual(calls.count, 0, 'calls');
    assertEqual(stage.listeners.length, 0, 'listeners left');
});
