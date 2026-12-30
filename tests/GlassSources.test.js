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


// Live glass is a blurred copy of what is behind a surface: on the desktop the wallpaper and
// the windows, in the overview the overview itself. The shell hides the windows while the
// overview is open. The dock is drawn there too: glass that kept only the wallpaper showed a
// wallpaper that was no longer behind it, and glass with no source at all is a black pill.

const DESKTOP = { isShown: true, isStatic: false, areWindowsShown: true, isOverviewShown: false };
const OVERVIEW = { isShown: true, isStatic: false, areWindowsShown: false, isOverviewShown: true };

test('liveGlassSources: on the desktop the glass shows the wallpaper and the windows', () => {
    const sources = liveGlassSources(DESKTOP);
    assertEqual(sources.hasWallpaper, true);
    assertEqual(sources.hasWindows, true);
    assertEqual(sources.hasOverview, false);
});

test('liveGlassSources: in the overview the glass shows the overview and drops the windows', () => {
    const sources = liveGlassSources(OVERVIEW);
    assertEqual(sources.hasOverview, true);
    assertEqual(sources.hasWindows, false);
});

test('liveGlassSources: in the overview the wallpaper stays beneath, so the glass is never empty', () => {
    assertEqual(liveGlassSources(OVERVIEW).hasWallpaper, true);
});

test('liveGlassSources: with the windows hidden and no overview the glass keeps the wallpaper', () => {
    const sources = liveGlassSources({ ...DESKTOP, areWindowsShown: false });
    assertEqual(sources.hasWallpaper, true);
    assertEqual(sources.hasWindows, false);
    assertEqual(sources.hasOverview, false);
});

test('liveGlassSources: hidden glass copies nothing', () => {
    for (const scene of [DESKTOP, OVERVIEW]) {
        const sources = liveGlassSources({ ...scene, isShown: false });
        assertEqual(sources.hasWallpaper, false);
        assertEqual(sources.hasWindows, false);
        assertEqual(sources.hasOverview, false);
    }
});

test('liveGlassSources: static glass is a picture and copies nothing', () => {
    for (const scene of [DESKTOP, OVERVIEW]) {
        const sources = liveGlassSources({ ...scene, isStatic: true });
        assertEqual(sources.hasWallpaper, false);
        assertEqual(sources.hasWindows, false);
        assertEqual(sources.hasOverview, false);
    }
});
