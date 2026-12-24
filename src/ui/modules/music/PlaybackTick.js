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

// The progress outline is a few hundred pixels long, so it moves by about one
// pixel per 1/400 of the track.
const PROGRESS_STEPS = 400;
const MIN_PROGRESS_TICK_MS = 250;
const MAX_PROGRESS_TICK_MS = 1000;
const MIN_TICK_MS = 20;

/**
 * How long the music pill can sleep while a track plays: until the progress
 * outline has visibly moved or the next timed lyric line starts, whichever
 * comes first. Returns null when neither will happen.
 *
 * @param {object} state
 * @param {number} state.durationMs track length
 * @param {boolean} state.hasProgress whether a progress outline is shown
 * @param {{time: number}[]} state.lyrics timed lines in order; empty when there are none
 * @param {number} state.lyricPositionMs playback position on the lyrics' clock
 */
export function nextPlaybackTickMs({ durationMs, hasProgress, lyrics, lyricPositionMs }) {
    let delay = null;

    if (hasProgress)
        delay = Math.min(MAX_PROGRESS_TICK_MS, Math.max(MIN_PROGRESS_TICK_MS, durationMs / PROGRESS_STEPS));

    const nextLine = lyrics.find(line => line.time > lyricPositionMs);
    if (nextLine) {
        const untilLine = nextLine.time - lyricPositionMs;
        if (delay === null || untilLine < delay) delay = untilLine;
    }

    return delay === null ? null : Math.max(MIN_TICK_MS, Math.round(delay));
}
