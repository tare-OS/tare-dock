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


import GLib from 'gi://GLib';
import GObject from 'gi://GObject';


const SCHEMA_FILE = 'org.gnome.shell.extensions.tare-dock.gschema.xml';
const OVERRIDE_FILE = '10_tare-dock.gschema.override';
const TYPE_BY_METHOD = {
    boolean: 'b',
    int: 'i',
    double: 'd',
    string: 's',
    strv: 'as',
};

export function projectPath(...parts) {
    const [helperFile] = GLib.filename_from_uri(import.meta.url);
    const testsDir = GLib.path_get_dirname(GLib.path_get_dirname(helperFile));
    return GLib.build_filenamev([GLib.path_get_dirname(testsDir), ...parts]);
}

export function readSchemaKeys() {
    const [, bytes] = GLib.file_get_contents(projectPath('schemas', SCHEMA_FILE));
    const xml = new TextDecoder().decode(bytes);
    const keys = new Map();
    for (const match of xml.matchAll(/<key name="([^"]+)" type="([^"]+)"/g))
        keys.set(match[1], match[2]);
    return keys;
}

function parseValue(type, text) {
    return GLib.Variant.parse(new GLib.VariantType(type), text.trim(), null, null).recursiveUnpack();
}

// The defaults a fresh install gets: the schema's own, then the override file on top.
export function readShippedDefaults() {
    const types = readSchemaKeys();
    const read = name => new TextDecoder().decode(GLib.file_get_contents(projectPath('schemas', name))[1]);
    const defaults = new Map();

    for (const [, key, body] of read(SCHEMA_FILE).matchAll(/<key name="([^"]+)" type="[^"]+">([\s\S]*?)<\/key>/g)) {
        const text = body.match(/<default>([\s\S]*?)<\/default>/)[1]
            .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, '$1')
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
        defaults.set(key, parseValue(types.get(key), text));
    }

    const overridden = new Set();
    for (const line of read(OVERRIDE_FILE).split('\n')) {
        const match = line.match(/^([a-z0-9-]+)=(.*)$/);
        if (!match) continue;
        if (!types.has(match[1])) throw new Error(`${OVERRIDE_FILE}: key '${match[1]}' is not in the schema`);
        defaults.set(match[1], parseValue(types.get(match[1]), match[2]));
        overridden.add(match[1]);
    }
    return { defaults, overridden };
}

export function createFakeSettings(values = {}) {
    const reads = [];
    const settings = { values, reads };

    for (const method of Object.keys(TYPE_BY_METHOD)) {
        settings[`get_${method}`] = key => {
            reads.push({ key, type: TYPE_BY_METHOD[method] });
            if (!(key in values)) throw new Error(`unexpected read of '${key}'`);
            return values[key];
        };
        settings[`set_${method}`] = (key, value) => {
            values[key] = value;
        };
    }

    return settings;
}

// Like createFakeSettings(), and it reports writes the way GSettings does: a
// 'changed' signal with the key, sent to whoever is connected.
export function createObservableSettings(values = {}) {
    const settings = createFakeSettings(values);
    const handlers = new Map();
    let nextId = 1;

    settings.handlers = handlers;
    settings.connect = (signal, callback) => {
        if (signal !== 'changed') throw new Error(`unexpected signal '${signal}'`);
        handlers.set(nextId, callback);
        return nextId++;
    };
    settings.disconnect = id => {
        handlers.delete(id);
    };

    for (const method of Object.keys(TYPE_BY_METHOD)) {
        settings[`set_${method}`] = (key, value) => {
            values[key] = value;
            for (const callback of [...handlers.values()]) callback(settings, key);
        };
    }

    return settings;
}

export function createRecordingSettings() {
    const reads = [];
    const settings = { reads };
    const sample = { boolean: false, int: 0, double: 0, string: '', strv: [] };

    for (const method of Object.keys(TYPE_BY_METHOD)) {
        settings[`get_${method}`] = key => {
            reads.push({ key, type: TYPE_BY_METHOD[method] });
            return sample[method];
        };
        settings[`set_${method}`] = () => {};
    }

    return settings;
}

export const FakeActor = GObject.registerClass({
    GTypeName: 'DhruvaTestFakeActor',
}, class FakeActor extends GObject.Object {
    constructor(props = {}) {
        super();
        Object.assign(this, { x: 0, y: 0, width: 0, height: 0, visible: true, styleClass: null, children: [] }, props);
    }

    get_stage() {
        return {};
    }

    get_transformed_position() {
        return [this.x, this.y];
    }

    get_transformed_size() {
        return [this.width, this.height];
    }

    get_style_class_name() {
        return this.styleClass;
    }

    get_children() {
        return this.children;
    }
});