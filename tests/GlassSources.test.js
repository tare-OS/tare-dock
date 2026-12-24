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



import { liveGlassSources } from '../src/ui/blur/GlassSources.js';
import { test, assertEqual } from './lib/assert.js';


// Live glass is a blurred copy of the wallpaper and of the windows behind a surface. The shell
// hides the windows while the overview is open. The dock is drawn there too, and its glass must
// keep the wallpaper, or the dock is a black pill in the overview and glass everywhere else.

test('liveGlassSources: on the desktop the glass shows the wallpaper and the windows', () => {
    const sources = liveGlassSources({ isShown: true, isStatic: false, areWindowsShown: true });
    assertEqual(sources.hasWallpaper, true);
    assertEqual(sources.hasWindows, true);
});

test('liveGlassSources: in the overview the glass keeps the wallpaper and drops the windows', () => {
    const sources = liveGlassSources({ isShown: true, isStatic: false, areWindowsShown: false });
    assertEqual(sources.hasWallpaper, true);
    assertEqual(sources.hasWindows, false);
});

test('liveGlassSources: hidden glass copies nothing', () => {
    const sources = liveGlassSources({ isShown: false, isStatic: false, areWindowsShown: true });
    assertEqual(sources.hasWallpaper, false);
    assertEqual(sources.hasWindows, false);
});

test('liveGlassSources: static glass is a picture and copies nothing', () => {
    const sources = liveGlassSources({ isShown: true, isStatic: true, areWindowsShown: true });
    assertEqual(sources.hasWallpaper, false);
    assertEqual(sources.hasWindows, false);
});
