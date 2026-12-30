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
 * Serves album covers to this computer only, each of one colour and as late as its address asks,
 * so a scenario can change song while a cover is still on its way.
 *
 *   gjs -m coverServer.js <port>
 *
 *   http://127.0.0.1:<port>/<rrggbb>/<delay-ms>/<any name>.png
 */

import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';


const COVER_PX = 320;
const ADDRESS = /^\/([0-9a-f]{6})\/(\d+)\//;

const server = new Soup.Server();
server.add_handler(null, (_server, message, path) => {
    const parts = ADDRESS.exec(path);
    if (!parts) {
        message.set_status(404, null);
        return;
    }
    const cover = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, COVER_PX, COVER_PX);
    cover.fill(parseInt(parts[1], 16) * 0x100 + 0xff);
    const [, bytes] = cover.save_to_bufferv('png', [], []);

    message.pause();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, Number(parts[2]), () => {
        message.set_status(200, null);
        message.set_response('image/png', Soup.MemoryUse.COPY, bytes);
        message.unpause();
        return GLib.SOURCE_REMOVE;
    });
});
server.listen_local(Number(ARGV[0]), Soup.ServerListenOptions.IPV4_ONLY);
new GLib.MainLoop(null, false).run();
