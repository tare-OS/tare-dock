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

import { test, assertDeepEqual, assertEqual } from './lib/assert.js';
import { USER_AGENT } from '../src/ui/modules/music/LyricsClient.js';


// This dock is a fork of Dhruva with a name of its own. Text a person reads (menus, settings,
// notifications) and lines written to the log must say Tare Dock, so a report or a search in the
// journal leads here and not to the upstream project. Code merged from upstream can bring the old
// name back; this lists every such line.
const OLD_NAME_IN_TEXT = /(['"`])(?:(?!\1).)*\bDhruva\b/;

// Places where the old name stays: [file, text on the line, why].
const KEPT = [
    ['src/ui/dock/DockUI.js', "name: 'Dhruva'", 'actor name the stylesheet styles, not text'],
    ['src/prefs/AboutPage.js', 'Based on Dhruva', 'link to the project this dock is forked from'],
    ['src/prefs/AboutPage.js', 'Author of Dhruva', 'credit for the author of that project'],
];

const repo = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]));

function sourceFiles(dir) {
    const files = [];
    const entries = Gio.File.new_for_path(dir).enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = entries.next_file(null); info; info = entries.next_file(null)) {
        const path = GLib.build_filenamev([dir, info.get_name()]);
        if (info.get_file_type() === Gio.FileType.DIRECTORY) files.push(...sourceFiles(path));
        else if (path.endsWith('.js')) files.push(path);
    }
    return files;
}

function isComment(line) {
    const text = line.trim();
    return text.startsWith('*') || text.startsWith('//') || text.startsWith('/*');
}

function isKept(file, line) {
    return KEPT.some(([keptFile, keptText]) => file === keptFile && line.includes(keptText));
}

function oldNameLines() {
    const found = [];
    const files = [...sourceFiles(GLib.build_filenamev([repo, 'src'])), `${repo}/extension.js`, `${repo}/prefs.js`];
    for (const path of files.sort()) {
        const file = path.slice(repo.length + 1);
        const lines = new TextDecoder().decode(GLib.file_get_contents(path)[1]).split('\n');
        lines.forEach((line, index) => {
            if (!isComment(line) && OLD_NAME_IN_TEXT.test(line) && !isKept(file, line))
                found.push(`${file}:${index + 1} ${line.trim()}`);
        });
    }
    return found;
}

test('Product name: no text or log line names the upstream project', () => {
    assertDeepEqual(oldNameLines(), []);
});

// Lyrics and cover servers ask a program to say who it is and where it lives, so they can reach
// the right project about its requests.
test('Product name: the name sent to lyrics and cover servers is this dock and its own address', () => {
    const metadata = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${repo}/metadata.json`)[1]));
    assertEqual(USER_AGENT, `TareDock (${metadata.url})`);
});
