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
 * The fade-out of the preview above a dock icon.
 *
 * Kept free of GObject-Introspection imports so it stays unit-testable
 * with plain GJS. The caller supplies the animation mode and duration.
 */

export const FADE_FLAG = '_isFadingOut';

/**
 * Fades the actor out, unless that fade is already running: the close call
 * comes several times for one close, and starting over each time made the
 * fade take longer than its duration.
 *
 * Returns true when a fade was started. onDone runs when it ended on its own,
 * not when something else took the actor over.
 */
export function fadeOutOnce(actor, hooks = {}) {
    if (actor[FADE_FLAG]) return false;

    actor[FADE_FLAG] = true;
    actor.remove_all_transitions();
    actor.ease({
        opacity: 0,
        duration: hooks.duration,
        mode: hooks.mode,
        onStopped: isFinished => {
            actor[FADE_FLAG] = false;
            if (isFinished && hooks.onDone) hooks.onDone();
        },
    });
    return true;
}
