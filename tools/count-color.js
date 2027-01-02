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
 * Counts the pixels of a picture that have a color, so that a scenario can check a color on the
 * screen. Colors that differ by less than the eye sees count as the same.
 *
 *   gjs -m count-color.js <picture.png> <x>,<y> <width>x<height> <#rrggbb>
 */

import GdkPixbuf from 'gi://GdkPixbuf';
import System from 'system';


const TOLERANCE = 6;

const [path, place, size, color] = ARGV;
const [x, y] = (place ?? '').split(',').map(Number);
const [width, height] = (size ?? '').split('x').map(Number);
const wanted = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color ?? '')?.slice(1).map(part => parseInt(part, 16));
if (!wanted || ![x, y, width, height].every(Number.isInteger)) {
    printerr('usage: gjs -m count-color.js <picture.png> <x>,<y> <width>x<height> <#rrggbb>');
    System.exit(2);
}

const picture = GdkPixbuf.Pixbuf.new_from_file(path);
const pixels = picture.get_pixels();
const step = picture.get_n_channels();
const stride = picture.get_rowstride();
const right = Math.min(x + width, picture.get_width());
const bottom = Math.min(y + height, picture.get_height());

let count = 0;
for (let row = y; row < bottom; row++) {
    for (let column = x; column < right; column++) {
        const at = row * stride + column * step;
        if (wanted.every((value, channel) => Math.abs(pixels[at + channel] - value) <= TOLERANCE)) count++;
    }
}
print(count);
