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



// What live glass copies from the screen behind it.
//
// On the desktop that is the wallpaper and the windows. While the overview is open the shell
// hides the windows and draws the overview in their place, so the glass copies the overview:
// its backdrop, and the workspaces as they shrink away from behind the surface. A surface
// shown there, such as the dock, is then glass over what is really behind it, not over a
// wallpaper that is no longer there.
//
// The wallpaper stays beneath the overview. Where the overview draws nothing, as with a theme
// that leaves its backdrop clear, the glass would have nothing to blur and turn black.
export function liveGlassSources({ isShown, isStatic, areWindowsShown, isOverviewShown }) {
    const isLive = isShown && !isStatic;
    return {
        hasWallpaper: isLive,
        hasWindows: isLive && areWindowsShown,
        hasOverview: isLive && isOverviewShown,
    };
}
