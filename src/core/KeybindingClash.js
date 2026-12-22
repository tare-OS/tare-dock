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

const MODIFIER_ALIASES = { primary: 'control', ctrl: 'control' };

// '<Shift><Super>1' and '<super><shift>1' name the same keys.
function normalizeAccel(accel) {
    const modifiers = [];
    const key = String(accel).replace(/<([^>]+)>/g, (_match, name) => {
        const modifier = name.toLowerCase();
        modifiers.push(MODIFIER_ALIASES[modifier] || modifier);
        return '';
    });
    return `${[...new Set(modifiers)].sort().join('+')}+${key.trim().toLowerCase()}`;
}

/**
 * Finds the key bindings that use an accelerator we also bind. When two
 * bindings share one, Mutter keeps whichever it happens to index last, so
 * which of them answers the keys changes from one session to the next.
 *
 * @param {string[]} ownAccels accelerators of our bindings
 * @param {Object<string, string[]>} others accelerators of other bindings, by name
 * @returns {string[]} the names in `others` that clash
 */
export function clashingBindings(ownAccels, others) {
    const own = new Set(ownAccels.map(normalizeAccel));
    return Object.keys(others).filter(name => others[name].some(accel => own.has(normalizeAccel(accel))));
}
