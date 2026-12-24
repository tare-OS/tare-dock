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


import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { Perf } from '../../core/Perf.js';
import { SharedInstance } from '../../core/SharedInstance.js';


Gio._promisify(Gio.File.prototype, 'query_info_async', 'query_info_finish');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async', 'enumerate_children_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async', 'next_files_finish');

// The start menu finds files by name, so it keeps a list of what is in the home folder.
// The list is made by walking the folder, and the walk asks only for what a folder listing
// and a stat give: no file is opened to find its type, and no icon or thumbnail is looked up.
// Those are found later, for the few results that are shown.
export const WALK_ATTRIBUTES = 'standard::name,standard::display-name,standard::type,standard::is-symlink,id::filesystem,time::modified,time::access';

const DESCRIBE_BY_NAME = 'standard::name,standard::display-name,standard::type,standard::is-symlink,thumbnail::path,time::modified,time::access';
const DESCRIBE_BY_CONTENT = `${DESCRIBE_BY_NAME},standard::content-type,standard::icon`;

const SKIPPED_DIRS = ['node_modules', '__pycache__', 'snap', 'venv', 'build', 'dist', 'target'];
const INDEX_LIMIT = 20000;
const INDEX_DEPTH = 8;
const INDEX_BATCH = 200;
const INDEX_TTL_US = 10 * 60 * 1000000;
const FOLDER_TYPE = 'inode/directory';

// What can ask for the list, from the one that asks latest to the one that asks earliest.
// The "when to look for files" setting names the earliest one that may.
const TRIGGERS = ['search', 'open', 'login'];

export function prepare(text) {
    return text.normalize('NFD').toLowerCase();
}

/** Whether `trigger` (a search, the menu opening, login) may make the list under the `timing` setting. */
export function walksOn(trigger, timing) {
    return TRIGGERS.indexOf(trigger) <= Math.max(0, TRIGGERS.indexOf(timing));
}

/**
 * What to ask about a single file that is going to be shown. By name, nothing in the answer
 * needs the file opened; by content, GIO reads the start of a file whose name does not tell its type.
 */
export function describeAttributes(fromContent) {
    return fromContent ? DESCRIBE_BY_CONTENT : DESCRIBE_BY_NAME;
}

function typeAndIconByName(name, isDirectory) {
    const contentType = isDirectory ? FOLDER_TYPE : Gio.content_type_guess(name, null)[0];
    return { contentType, gicon: Gio.content_type_get_icon(contentType) };
}

/** The type and icon of a file asked about with describeAttributes(fromContent). */
export function typeAndIcon(info, fromContent) {
    if (fromContent) return { contentType: info.get_content_type() || '', gicon: info.get_icon() };
    return typeAndIconByName(info.get_name(), info.get_file_type() === Gio.FileType.DIRECTORY);
}

/** Gives an entry from the walk a type and an icon from its name alone, without touching the disk. */
export function fillNameDetails(entry) {
    if (entry.contentType === undefined) Object.assign(entry, typeAndIconByName(entry.name, entry.isDirectory));
    return entry;
}

export class FileIndex {
    constructor({
        root = GLib.get_home_dir(),
        limit = INDEX_LIMIT,
        depth = INDEX_DEPTH,
        ttlUs = INDEX_TTL_US,
        now = GLib.get_monotonic_time,
        filesystemOf = info => info.get_attribute_string('id::filesystem'),
    } = {}) {
        this._root = root;
        this._limit = limit;
        this._depth = depth;
        this._ttlUs = ttlUs;
        this._now = now;
        this._filesystemOf = filesystemOf;
        this._files = [];
        this._version = 0;
        this._walks = 0;
        this._promise = null;
        this._time = 0;
        this._otherDrives = false;
        this._cancellable = null;
    }

    get files() {
        return this._files;
    }

    /** Changes whenever a new list is in, so a caller can tell whether its results are stale. */
    get version() {
        return this._version;
    }

    get walks() {
        return this._walks;
    }

    /**
     * Makes the list if there is none, if it is older than ten minutes, or if it was made with
     * another answer to `otherDrives`. The list in use stays in use until the new one is complete.
     */
    ensure({ otherDrives = false } = {}) {
        const now = this._now();
        if (this._promise && now - this._time <= this._ttlUs && otherDrives === this._otherDrives) return this._promise;

        this._cancel();
        this._time = now;
        this._otherDrives = otherDrives;
        this._walks++;
        if (Perf.enabled) Perf.count('startmenu.index.runs');

        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._promise = this._walk(otherDrives, cancellable).catch(() => { });
        return this._promise;
    }

    /** Drops the list and any walk under way. The next ensure() makes it again. */
    clear() {
        this._cancel();
        this._promise = null;
        if (this._files.length > 0) this._version++;
        this._files = [];
    }

    destroy() {
        this.clear();
    }

    _cancel() {
        if (this._cancellable) this._cancellable.cancel();
        this._cancellable = null;
    }

    async _walk(otherDrives, cancellable) {
        const root = Gio.File.new_for_path(this._root);
        const rootInfo = await root.query_info_async('standard::name,id::filesystem', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, cancellable);
        const walk = { files: [], cancellable, drive: otherDrives ? null : this._filesystemOf(rootInfo) };

        await this._scan(root, 0, walk);
        if (cancellable.is_cancelled()) return;

        this._files = walk.files;
        this._version++;
        if (Perf.enabled) Perf.count('startmenu.index.files', walk.files.length);
    }

    async _scan(dir, level, walk) {
        let enumerator;
        try {
            enumerator = await dir.enumerate_children_async(WALK_ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, walk.cancellable);
        } catch (_e) {
            return;
        }

        const location = dir.get_path();
        const subdirs = [];
        while (walk.files.length < this._limit) {
            let infos;
            try {
                infos = await enumerator.next_files_async(INDEX_BATCH, GLib.PRIORITY_LOW, walk.cancellable);
            } catch (_e) {
                break;
            }
            if (infos.length === 0) break;

            for (const info of infos) {
                const name = info.get_name();
                if (name.startsWith('.') || SKIPPED_DIRS.includes(name)) continue;
                if (info.get_file_type() === Gio.FileType.SYMBOLIC_LINK) continue;

                const entry = this._entry(location, level, info);
                if (!entry) continue;
                walk.files.push(entry);

                const isOnDrive = walk.drive === null || this._filesystemOf(info) === walk.drive;
                if (entry.isDirectory && level < this._depth && !info.get_is_symlink() && isOnDrive) subdirs.push(dir.get_child(name));
            }
        }
        enumerator.close_async(GLib.PRIORITY_LOW, null, () => { });

        for (const subdir of subdirs) {
            if (walk.files.length >= this._limit || walk.cancellable.is_cancelled()) break;
            await this._scan(subdir, level + 1, walk);
        }
    }

    _entry(location, level, info) {
        let uri;
        try {
            uri = GLib.filename_to_uri(GLib.build_filenamev([location, info.get_name()]), null);
        } catch (_e) {
            return null;
        }

        const name = info.get_display_name();
        const modified = info.get_attribute_uint64('time::modified');
        return {
            uri,
            name,
            preparedName: prepare(name),
            isDirectory: info.get_file_type() === Gio.FileType.DIRECTORY,
            location,
            dirCount: level,
            lastUse: Math.max(modified, info.get_attribute_uint64('time::access')),
            time: modified,
        };
    }
}

const sharedIndex = new SharedInstance(() => new FileIndex(), index => index.destroy());

/** The one list all docks share. Pair every call with releaseFileIndex(). */
export function acquireFileIndex() {
    return sharedIndex.acquire();
}

export function releaseFileIndex() {
    sharedIndex.release();
}
