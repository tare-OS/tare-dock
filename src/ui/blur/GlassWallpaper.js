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



import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';


// The wallpaper that live glass blurs: one hidden copy per monitor, shared by every glass
// surface, each of which paints it through a clone.
//
// The shell's own wallpaper cannot be used for this. It lives among the windows and skips
// the parts a window covers, and that stays so while the overview keeps the windows hidden:
// glass shown there, such as the dock, was black wherever a window had been behind it.
// This copy sits outside the windows, so it is always whole. The pictures themselves are
// shared with the shell's wallpaper, so the copy costs no extra memory for them.

let group = null;
let managers = [];
let userCount = 0;

function destroyManagers() {
    managers.forEach(manager => manager.destroy());
    managers = [];
}

function rebuild() {
    destroyManagers();
    managers = Main.layoutManager.monitors.map((_monitor, monitorIndex) => new Background.BackgroundManager({
        container: group,
        layoutManager: Main.layoutManager,
        monitorIndex,
    }));
}

// The copy is going away: drop what was built in it, while its wallpapers are still alive.
//
// This is not only the end of our own release. A shell that shuts down does not disable its
// extensions first: it destroys every actor, and it reaches this copy before the glass that
// still uses it. The release that follows must then find nothing left to destroy.
function onGroupDestroyed() {
    destroyManagers();
    group = null;
}

// Returns the actor to clone. Every call must be matched by one releaseGlassWallpaper().
export function acquireGlassWallpaper() {
    if (!group) {
        group = new Clutter.Actor({ name: 'TareDockGlassWallpaper', visible: false, reactive: false });
        Main.layoutManager.uiGroup.insert_child_below(group, null);
        Main.layoutManager.connectObject('monitors-changed', rebuild, group);
        group.connect('destroy', onGroupDestroyed);
        rebuild();
    }
    userCount++;
    return group;
}

export function releaseGlassWallpaper() {
    if (userCount === 0) return;
    userCount--;
    if (userCount > 0 || !group) return;

    Main.layoutManager.disconnectObject(group);
    group.destroy();
}
