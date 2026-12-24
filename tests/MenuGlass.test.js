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


import { Settings } from '../src/core/SettingsManager.js';
import { menuGlassFill } from '../src/ui/shared/MenuGlass.js';
import { test, assertEqual } from './lib/assert.js';
import { createFakeSettings } from './lib/fakes.js';


// With blur on a menu is glass: the blurred screen behind it shows through. Over a bright
// window that leaves white text on a light background. The "Menu Background" setting lays a
// dark layer over the glass; these tests pin how the setting turns into that layer's colour.

function withMenuBackground(value, body) {
    Settings.init(createFakeSettings({ 'blur-menu-background': value }));
    try {
        body();
    } finally {
        Settings.destroy();
    }
}

test('menuGlassFill: the setting is the strength of the dark layer', () => {
    withMenuBackground(0.75, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 0.75)'));
});

test('menuGlassFill: 0 leaves the bare glass and 1 hides what is behind', () => {
    withMenuBackground(0, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 0)'));
    withMenuBackground(1, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 1)'));
});

test('menuGlassFill: values outside 0..1 are clamped', () => {
    withMenuBackground(-0.5, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 0)'));
    withMenuBackground(3, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 1)'));
});

test('menuGlassFill: slider steps do not leak rounding noise into the colour', () => {
    withMenuBackground(0.1 + 0.2, () => assertEqual(menuGlassFill(), 'rgba(24, 24, 31, 0.3)'));
});
