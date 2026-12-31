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
 * A plain window for the measuring scenarios to open, focus, minimize and
 * close. It stays open until the process is stopped.
 *
 *   gjs -m window.js [title] [fullscreen|maximized] [--app=ID]
 *
 * With --app the window belongs to the app of that desktop file, as the shell sees it.
 */

import Gtk from 'gi://Gtk?version=4.0';
import GLib from 'gi://GLib';


const appId = ARGV.find(arg => arg.startsWith('--app='))?.slice('--app='.length);
const [title, size] = ARGV.filter(arg => !arg.startsWith('--'));
// GTK gives this name to the shell as the window's app.
if (appId) GLib.set_prgname(appId);
Gtk.init();

const window = new Gtk.Window({ title: title || 'perf window', default_width: 640, default_height: 420 });
const loop = new GLib.MainLoop(null, false);
window.connect('close-request', () => loop.quit());
if (size === 'fullscreen') window.fullscreen();
if (size === 'maximized') window.maximize();
window.present();
loop.run();
