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
 * Puts pictures next to each other in one, so an animation, or a before and an after, can be
 * looked at in one go.
 *
 *   gjs -m sheet.js <out.png> [--columns=N] [--width=N] [--crop=X,Y,W,H] <picture or film folder>...
 *
 * --width is how wide each picture is drawn (480 unless given) and --crop takes only that part of
 * each. A folder stands for all its pictures in order of name; --most=N takes at most N of them,
 * evenly spread, with the first and the last.
 */

import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import System from 'system';


const GAP = 6;
const BACKGROUND = 0x303030ff;

function option(name, fallback) {
    const given = ARGV.find(arg => arg.startsWith(`--${name}=`));
    return given ? given.slice(name.length + 3) : fallback;
}

function spread(items, most) {
    if (items.length <= most) return items;
    if (most < 2) return items.slice(0, most);
    return Array.from({ length: most }, (_, i) => items[Math.round(i * (items.length - 1) / (most - 1))]);
}

function picturesOf(path) {
    const file = Gio.File.new_for_path(path);
    if (file.query_file_type(Gio.FileQueryInfoFlags.NONE, null) !== Gio.FileType.DIRECTORY) return [path];
    const names = [];
    for (const info of file.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null)) names.push(info.get_name());
    return names.filter(name => name.endsWith('.png')).sort().map(name => file.get_child(name).get_path());
}

const [out, ...sources] = ARGV.filter(arg => !arg.startsWith('--'));
if (!out || sources.length === 0) {
    printerr('usage: gjs -m sheet.js <out.png> [--columns=N] [--width=N] [--most=N] [--crop=X,Y,W,H] <picture or film folder>...');
    System.exit(2);
}

const columns = Number(option('columns', 4));
const width = Number(option('width', 480));
const most = Number(option('most', 24));
const crop = option('crop', null)?.split(',').map(Number);

const tiles = sources.flatMap(source => spread(picturesOf(source), most)).map(path => {
    let picture = GdkPixbuf.Pixbuf.new_from_file(path);
    if (crop) {
        const [x, y, w, h] = crop;
        picture = picture.new_subpixbuf(x, y, Math.min(w, picture.get_width() - x), Math.min(h, picture.get_height() - y));
    }
    const height = Math.max(1, Math.round(picture.get_height() * width / picture.get_width()));
    return picture.scale_simple(width, height, GdkPixbuf.InterpType.BILINEAR);
});
if (tiles.length === 0) {
    printerr('sheet.js: there are no pictures there');
    System.exit(1);
}

const rowHeight = Math.max(...tiles.map(tile => tile.get_height()));
const usedColumns = Math.min(columns, tiles.length);
const rows = Math.ceil(tiles.length / columns);
const sheet = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8,
    usedColumns * (width + GAP) + GAP, rows * (rowHeight + GAP) + GAP);
sheet.fill(BACKGROUND);
tiles.forEach((tile, index) => {
    const x = GAP + (index % columns) * (width + GAP);
    const y = GAP + Math.floor(index / columns) * (rowHeight + GAP);
    tile.composite(sheet, x, y, tile.get_width(), tile.get_height(), x, y, 1, 1, GdkPixbuf.InterpType.NEAREST, 255);
});
sheet.savev(out, 'png', [], []);
print(`${tiles.length} pictures in ${out}`);
