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
 * Keeps effects of a window switched off while others need them out of the way.
 *
 * Two animations can overlap on one window, when it is restored while it is
 * still being minimized. An effect therefore comes back on only when the last
 * holder has let go of it, and stays off when its owner turns it on meanwhile.
 */
const held = new Map();

/** Switches the effects off; returns those to hand to releaseEffects(). Effects their owner has off are left alone. */
export function holdEffects(effects) {
    const taken = effects.filter(effect => effect.enabled || held.has(effect));
    for (const effect of taken) {
        const hold = held.get(effect);
        if (hold) {
            hold.holders++;
            continue;
        }
        effect.enabled = false;
        const signalId = effect.connect('notify::enabled', () => {
            if (effect.enabled) effect.enabled = false;
        });
        held.set(effect, { holders: 1, signalId });
    }
    return taken;
}

export function releaseEffects(effects) {
    for (const effect of effects) {
        const hold = held.get(effect);
        if (!hold || --hold.holders > 0) continue;
        held.delete(effect);
        effect.disconnect(hold.signalId);
        // An effect that has been taken off its window has nothing to come back to.
        if (effect.get_actor()) effect.enabled = true;
    }
}
