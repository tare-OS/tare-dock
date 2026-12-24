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

import { Perf, answerPerfRequest } from '../src/core/Perf.js';
import { test, assertEqual, assertDeepEqual } from './lib/assert.js';


function withPerf(clockValues, fn) {
    const values = clockValues.slice();
    Perf.enable(() => values.shift());
    try {
        fn();
    } finally {
        Perf.disable();
    }
}

test('Perf: records nothing while disabled', () => {
    Perf.count('reads');
    Perf.gauge('timers', 1);
    Perf.end('frame', Perf.begin('frame'));
    assertDeepEqual(Perf.snapshot(), { counters: {}, timers: {}, gauges: {} });
});

test('Perf: count adds up per name', () => {
    withPerf([], () => {
        Perf.count('reads');
        Perf.count('reads', 3);
        Perf.count('scans');
        assertDeepEqual(Perf.snapshot().counters, { reads: 4, scans: 1 });
    });
});

test('Perf: a section records calls, total time and the slowest call', () => {
    withPerf([100, 150, 200, 500], () => {
        Perf.end('frame', Perf.begin('frame'));
        Perf.end('frame', Perf.begin('frame'));
        assertDeepEqual(Perf.snapshot().timers, { frame: { calls: 2, totalUs: 350, maxUs: 300 } });
    });
});

test('Perf: counts inside a section are also attributed to it', () => {
    withPerf([0, 10], () => {
        const t0 = Perf.begin('frame');
        Perf.count('reads');
        Perf.count('reads');
        Perf.end('frame', t0);
        Perf.count('reads');
        assertDeepEqual(Perf.snapshot().counters, { 'reads': 3, 'frame>reads': 2 });
    });
});

test('Perf: counts inside nested sections are attributed to each of them', () => {
    withPerf([0, 1, 2, 3], () => {
        const outer = Perf.begin('render');
        const inner = Perf.begin('model');
        Perf.count('reads');
        Perf.end('model', inner);
        Perf.end('render', outer);
        assertDeepEqual(Perf.snapshot().counters, { 'reads': 1, 'render>reads': 1, 'model>reads': 1 });
    });
});

test('Perf: ending an outer section closes an inner one left open', () => {
    withPerf([0, 1, 2], () => {
        const outer = Perf.begin('render');
        Perf.begin('model');
        Perf.end('render', outer);
        Perf.count('reads');
        assertDeepEqual(Perf.snapshot().counters, { reads: 1 });
    });
});

test('Perf: a gauge tracks the live value and its peak', () => {
    withPerf([], () => {
        Perf.gauge('timers', 1);
        Perf.gauge('timers', 1);
        Perf.gauge('timers', -1);
        assertDeepEqual(Perf.snapshot().gauges, { timers: { current: 1, peak: 2 } });
    });
});

test('Perf: reset clears counts and timings but keeps live gauge values', () => {
    withPerf([0, 5], () => {
        Perf.count('reads');
        Perf.end('frame', Perf.begin('frame'));
        Perf.gauge('timers', 1);
        Perf.gauge('timers', 1);
        Perf.gauge('timers', -1);
        Perf.reset();
        assertDeepEqual(Perf.snapshot(), { counters: {}, timers: {}, gauges: { timers: { current: 1, peak: 1 } } });
    });
});

test('Perf: disabling drops what was recorded', () => {
    withPerf([], () => {
        Perf.count('reads');
        Perf.gauge('timers', 1);
    });
    Perf.enable(() => 0);
    try {
        assertDeepEqual(Perf.snapshot(), { counters: {}, timers: {}, gauges: {} });
        assertEqual(Perf.enabled, true);
    } finally {
        Perf.disable();
    }
});

test('Perf: a snapshot request is answered with its id and the recorded data', () => {
    withPerf([], () => {
        Perf.count('reads', 2);
        assertDeepEqual(JSON.parse(answerPerfRequest('7 snapshot\n')),
            { id: '7', counters: { reads: 2 }, timers: {}, gauges: {} });
        assertDeepEqual(Perf.snapshot().counters, { reads: 2 });
    });
});

test('Perf: a reset request answers with the data so far, then starts a new window', () => {
    withPerf([], () => {
        Perf.count('reads', 2);
        assertDeepEqual(JSON.parse(answerPerfRequest('8 reset')).counters, { reads: 2 });
        assertDeepEqual(Perf.snapshot().counters, {});
    });
});

test('Perf: an unknown or malformed request is ignored', () => {
    withPerf([], () => {
        Perf.count('reads');
        assertEqual(answerPerfRequest('9 wipe'), null);
        assertEqual(answerPerfRequest('snapshot'), null);
        assertEqual(answerPerfRequest(''), null);
        assertDeepEqual(Perf.snapshot().counters, { reads: 1 });
    });
});
