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
 * Counters for measuring what the dock costs. Off unless the shell was started
 * with TARE_DOCK_PERF=1 (see PerfDump.js), and kept free of GI imports so the
 * unit tests can drive it.
 *
 * Call sites on hot paths guard with `if (Perf.enabled)`, so a disabled probe
 * costs one boolean check.
 */
export const Perf = {
    enabled: false,
    _now: null,
    _counters: new Map(),
    _timers: new Map(),
    _gauges: new Map(),
    _sections: [],

    /** @param {() => number} now clock in microseconds */
    enable(now) {
        this._clear();
        this._now = now;
        this.enabled = true;
    },

    disable() {
        this.enabled = false;
        this._now = null;
        this._clear();
    },

    /** Adds to a counter, and to `<section>><name>` for every section that is open. */
    count(name, n = 1) {
        if (!this.enabled) return;
        this._add(name, n);
        for (const section of this._sections) this._add(`${section}>${name}`, n);
    },

    /** Moves a live quantity (timers alive, widgets alive) up or down. */
    gauge(name, delta) {
        if (!this.enabled) return;
        const gauge = this._gauges.get(name) || { current: 0, peak: 0 };
        gauge.current += delta;
        if (gauge.current > gauge.peak) gauge.peak = gauge.current;
        this._gauges.set(name, gauge);
    },

    /** Opens a timed section; pass the result to end(). */
    begin(name) {
        if (!this.enabled) return 0;
        this._sections.push(name);
        return this._now();
    },

    end(name, t0) {
        if (!this.enabled) return;
        const elapsed = this._now() - t0;
        const depth = this._sections.lastIndexOf(name);
        if (depth >= 0) this._sections.length = depth;

        const timer = this._timers.get(name) || { calls: 0, totalUs: 0, maxUs: 0 };
        timer.calls++;
        timer.totalUs += elapsed;
        if (elapsed > timer.maxUs) timer.maxUs = elapsed;
        this._timers.set(name, timer);
    },

    /** Starts a new measuring window. Gauges describe what is alive now, so they carry over. */
    reset() {
        this._counters.clear();
        this._timers.clear();
        for (const gauge of this._gauges.values()) gauge.peak = gauge.current;
    },

    snapshot() {
        return {
            counters: Object.fromEntries(this._counters),
            timers: Object.fromEntries(this._timers),
            gauges: Object.fromEntries(this._gauges),
        };
    },

    _add(name, n) {
        this._counters.set(name, (this._counters.get(name) || 0) + n);
    },

    _clear() {
        this._counters.clear();
        this._timers.clear();
        this._gauges.clear();
        this._sections.length = 0;
    },
};

/**
 * Answers one line of the form "<id> snapshot" or "<id> reset" with the data
 * recorded so far as JSON; "reset" then starts a new measuring window.
 * Anything else returns null.
 */
export function answerPerfRequest(text) {
    const match = /^(\S+) (snapshot|reset)\s*$/.exec(text);
    if (!match) return null;

    const reply = JSON.stringify({ id: match[1], ...Perf.snapshot() });
    if (match[2] === 'reset') Perf.reset();
    return reply;
}
