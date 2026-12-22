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
import { nextPlaybackTickMs } from '../src/ui/modules/music/PlaybackTick.js';


const LINES = [{ time: 0 }, { time: 1000 }, { time: 3000 }];

const CASES = [
    {
        name: 'a 4 minute track moves the progress one step every 600 ms',
        input: { durationMs: 240000, hasProgress: true, lyrics: [], lyricPositionMs: 0 },
        want: 600,
    },
    {
        name: 'a short clip does not tick faster than every 250 ms',
        input: { durationMs: 30000, hasProgress: true, lyrics: [], lyricPositionMs: 0 },
        want: 250,
    },
    {
        name: 'a long mix still ticks once a second',
        input: { durationMs: 7200000, hasProgress: true, lyrics: [], lyricPositionMs: 0 },
        want: 1000,
    },
    {
        name: 'with no progress shown and no lyrics there is nothing to wait for',
        input: { durationMs: 240000, hasProgress: false, lyrics: [], lyricPositionMs: 0 },
        want: null,
    },
    {
        name: 'the wait ends when the next lyric line starts',
        input: { durationMs: 240000, hasProgress: false, lyrics: LINES, lyricPositionMs: 620 },
        want: 380,
    },
    {
        name: 'a line that starts exactly now is already showing, so the wait is for the one after',
        input: { durationMs: 240000, hasProgress: false, lyrics: LINES, lyricPositionMs: 1000 },
        want: 2000,
    },
    {
        name: 'the next lyric line wins when it comes before the progress step',
        input: { durationMs: 240000, hasProgress: true, lyrics: LINES, lyricPositionMs: 620 },
        want: 380,
    },
    {
        name: 'the progress step wins when the next lyric line is further away',
        input: { durationMs: 240000, hasProgress: true, lyrics: LINES, lyricPositionMs: 1100 },
        want: 600,
    },
    {
        name: 'after the last lyric line only the progress is left',
        input: { durationMs: 240000, hasProgress: true, lyrics: LINES, lyricPositionMs: 5000 },
        want: 600,
    },
    {
        name: 'after the last lyric line with no progress shown there is nothing to wait for',
        input: { durationMs: 240000, hasProgress: false, lyrics: LINES, lyricPositionMs: 5000 },
        want: null,
    },
    {
        name: 'a line that is almost due is not waited for in less than 20 ms',
        input: { durationMs: 240000, hasProgress: false, lyrics: LINES, lyricPositionMs: 995 },
        want: 20,
    },
    {
        name: 'a lyrics offset that puts the position before the first line waits for that line',
        input: { durationMs: 240000, hasProgress: false, lyrics: [{ time: 4000 }], lyricPositionMs: -500 },
        want: 4500,
    },
];

for (const { name, input, want } of CASES) {
    test(`PlaybackTick: ${name}`, () => {
        assertEqual(nextPlaybackTickMs(input), want);
    });
}
