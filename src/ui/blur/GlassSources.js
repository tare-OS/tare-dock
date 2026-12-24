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



// What live glass copies from the screen behind it. The shell hides the windows while the
// overview is open, so they leave the glass too. The wallpaper stays: without it the glass
// has nothing to blur and a surface shown in the overview, such as the dock, turns black.
export function liveGlassSources({ isShown, isStatic, areWindowsShown }) {
    const hasWallpaper = isShown && !isStatic;
    return { hasWallpaper, hasWindows: hasWallpaper && areWindowsShown };
}
