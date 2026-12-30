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
 * Compares two recordings of the "zoom-replay" scenario, file by file.
 *
 *   gjs -m replay-diff.js <before-folder> <after-folder> [--values=N] [--pixels=N] [--ignore=X,Y,W,H]...
 *
 * A .json file holds numbers the dock was showing: two of them differ when they are more
 * than --values apart (0 unless given). A .png file is a picture of the screen: two pixels
 * differ when one of their colour channels is more than --pixels apart (0 unless given).
 * The parts of the screen that the .json next to a picture lists under "ignore" are left out, and
 * so are the ones given with --ignore, such as the top bar with its clock. That way two folders
 * of PERF_SHOTS pictures can be compared too.
 *
 * Two files in which the dock has another size cannot be compared and are reported as LAYOUT.
 * That is what happens in panel mode when a status icon of the machine came or went.
 *
 * Exits with 1 when anything differs, or when a file is in only one of the folders.
 */

import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import System from 'system';


function option(name, fallback) {
    const given = ARGV.find(arg => arg.startsWith(`--${name}=`));
    return given ? Number(given.slice(name.length + 3)) : fallback;
}

const folders = ARGV.filter(arg => !arg.startsWith('--'));
if (folders.length !== 2) {
    printerr('usage: gjs -m replay-diff.js <before-folder> <after-folder> [--values=N] [--pixels=N]');
    System.exit(2);
}
const [beforeDir, afterDir] = folders.map(path => Gio.File.new_for_path(path));
const valueTolerance = option('values', 0);
const pixelTolerance = option('pixels', 0);
const alwaysIgnored = ARGV
    .filter(arg => arg.startsWith('--ignore='))
    .map(arg => arg.slice('--ignore='.length).split(',').map(Number));

function listNames(dir) {
    const names = [];
    for (const info of dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null)) names.push(info.get_name());
    return names.sort();
}

function readJson(file) {
    return JSON.parse(new TextDecoder().decode(file.load_contents(null)[1]));
}

/** Walks two values side by side and notes every place where they are not the same. */
function compareValues(before, after, path, result) {
    if (typeof before === 'number' && typeof after === 'number') {
        result.compared++;
        const distance = Math.abs(before - after);
        if (distance > valueTolerance) {
            result.different++;
            if (distance > result.largest) result.largest = distance;
            result.first ??= `${path}: ${before} -> ${after}`;
        }
        return;
    }
    if (before !== null && after !== null && typeof before === 'object' && typeof after === 'object') {
        const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
        for (const key of keys) compareValues(before[key], after[key], `${path}/${key}`, result);
        return;
    }
    result.compared++;
    if (before !== after) {
        result.different++;
        result.first ??= `${path}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`;
    }
}

/** Says how the dock's size differs between two recordings, or null when it is the same. */
function layoutChange(before, after) {
    const [, , beforeWidth, beforeHeight] = before.dockRect ?? [];
    const [, , afterWidth, afterHeight] = after.dockRect ?? [];
    if (beforeWidth === afterWidth && beforeHeight === afterHeight) return null;
    return `the dock is ${beforeWidth} x ${beforeHeight} in one and ${afterWidth} x ${afterHeight} in the other`;
}

function comparePictures(beforeFile, afterFile, ignored) {
    const before = GdkPixbuf.Pixbuf.new_from_file(beforeFile.get_path());
    const after = GdkPixbuf.Pixbuf.new_from_file(afterFile.get_path());
    const width = before.get_width();
    const height = before.get_height();
    if (width !== after.get_width() || height !== after.get_height() || before.get_n_channels() !== after.get_n_channels())
        return { different: width * height, largest: 255, box: 'the pictures are not the same size' };

    const channels = before.get_n_channels();
    const beforeStride = before.get_rowstride();
    const afterStride = after.get_rowstride();
    const beforePixels = before.get_pixels();
    const afterPixels = after.get_pixels();
    const isIgnored = (x, y) => ignored.some(([rx, ry, rw, rh]) => x >= rx && x < rx + rw && y >= ry && y < ry + rh);

    let different = 0;
    let largest = 0;
    let left = width;
    let right = -1;
    let top = height;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let distance = 0;
            for (let c = 0; c < channels; c++) {
                const d = Math.abs(beforePixels[y * beforeStride + x * channels + c] - afterPixels[y * afterStride + x * channels + c]);
                if (d > distance) distance = d;
            }
            if (distance <= pixelTolerance || isIgnored(x, y)) continue;
            different++;
            if (distance > largest) largest = distance;
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
        }
    }
    return { different, largest, box: different > 0 ? `x ${left}..${right}, y ${top}..${bottom}` : '' };
}

const beforeNames = listNames(beforeDir);
const afterNames = new Set(listNames(afterDir));
// A picture of a dock with another size differs everywhere, which says nothing more.
const changedLayouts = new Set();
let failures = 0;

for (const name of beforeNames) {
    if (!afterNames.delete(name)) {
        failures++;
        print(`MISSING  ${name}: only in ${beforeDir.get_path()}`);
        continue;
    }
    const beforeFile = beforeDir.get_child(name);
    const afterFile = afterDir.get_child(name);

    if (name.endsWith('.json')) {
        const before = readJson(beforeFile);
        const after = readJson(afterFile);
        const layout = layoutChange(before, after);
        if (layout) {
            failures++;
            changedLayouts.add(name.replace(/\.json$/, '').replace(/^(frames|pose)-/, ''));
            print(`LAYOUT   ${name}: ${layout}, so the two cannot be compared. If a status icon of the machine came or went, run both again.`);
            continue;
        }
        // Where the changing parts of the screen are is not something the dock decides.
        delete before.ignore;
        delete after.ignore;
        const result = { compared: 0, different: 0, largest: 0, first: null };
        compareValues(before, after, '', result);
        if (result.different === 0) {
            print(`same     ${name}: ${result.compared} values`);
        } else {
            failures++;
            print(`DIFFERS  ${name}: ${result.different} of ${result.compared} values, the largest by ${result.largest}; first at ${result.first}`);
        }
    } else if (name.endsWith('.png')) {
        if (changedLayouts.has(name.replace(/\.png$/, '').replace(/^pose-/, ''))) continue;
        const sceneName = name.replace(/\.png$/, '.json');
        const ignored = [beforeDir, afterDir]
            .map(dir => dir.get_child(sceneName))
            .flatMap(scene => scene.query_exists(null) ? readJson(scene).ignore ?? [] : [])
            .concat(alwaysIgnored);
        const result = comparePictures(beforeFile, afterFile, ignored);
        if (result.different === 0) {
            print(`same     ${name}`);
        } else {
            failures++;
            print(`DIFFERS  ${name}: ${result.different} pixels, the largest by ${result.largest} of 255; ${result.box}`);
        }
    }
}

for (const name of afterNames) {
    failures++;
    print(`MISSING  ${name}: only in ${afterDir.get_path()}`);
}

if (failures > 0) {
    print(`${failures} of the files differ.`);
    System.exit(1);
}
print('The two recordings are the same.');
