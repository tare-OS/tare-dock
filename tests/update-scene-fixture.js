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


// Writes "tests/fixtures/magnifier-scenes.json" from what computeScene() answers now.
// Run it only when a change to the zoom's numbers is meant: gjs -m tests/update-scene-fixture.js

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { sceneCases, snapshotOf } from './lib/sceneCases.js';

const fixture = Gio.File.new_for_uri(import.meta.url).get_parent().resolve_relative_path('fixtures/magnifier-scenes.json');

const snapshots = {};
for (const sceneCase of sceneCases()) snapshots[sceneCase.name] = snapshotOf(sceneCase);

GLib.file_set_contents(fixture.get_path(), `${JSON.stringify(snapshots, null, 1)}\n`);
print(`Wrote ${Object.keys(snapshots).length} scenes to ${fixture.get_path()}`);
