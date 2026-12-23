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

import { test, assertEqual, assertTrue, assertFalse, assertDeepEqual } from './lib/assert.js';
import { useImageAsFolderIcon } from '../src/ui/folder-menu/FolderIconFiles.js';


// Runs the body with a picture to choose and an empty icon folder, and removes both afterwards.
async function withWorkDir(body) {
    const dir = GLib.dir_make_tmp('tare-dock-folder-icon-XXXXXX');
    const picked = GLib.build_filenamev([dir, 'Picked Photo.PNG']);
    GLib.file_set_contents(picked, 'picture');
    const icons = GLib.build_filenamev([dir, 'icons']);
    GLib.mkdir_with_parents(icons, 0o755);
    try {
        await body({ dir, picked, icons });
    } finally {
        removeAll(dir);
    }
}

function listed(dir) {
    const names = [];
    const entries = Gio.File.new_for_path(dir).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info = entries.next_file(null); info; info = entries.next_file(null)) names.push(info.get_name());
    return names.sort();
}

function removeAll(dir) {
    const file = Gio.File.new_for_path(dir);
    if (file.query_file_type(Gio.FileQueryInfoFlags.NONE, null) === Gio.FileType.DIRECTORY)
        listed(dir).forEach(name => removeAll(GLib.build_filenamev([dir, name])));
    file.delete(null);
}

// A dock as the picker's answer sees it: the folder menu that asked is already gone.
function dockWith(folders) {
    const updates = [];
    const folderManager = {
        getFolders: () => folders,
        updateFolder(id, name, icon) {
            updates.push({ id, name, icon });
            const folder = folders.find(f => f.id === id);
            if (icon !== undefined) folder.icon = icon;
        },
    };
    return { dockUI: { folderManager }, updates };
}

async function until(condition) {
    for (let i = 0; i < 100 && !condition(); i++)
        await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => (resolve(), GLib.SOURCE_REMOVE)));
    return condition();
}

test('Folder icon: a chosen picture is copied and becomes the icon of the folder', () => withWorkDir(async work => {
    const folders = [{ id: 'other', name: 'Other', icon: 'folder', apps: [] }, { id: 'games', name: 'Games', icon: 'folder', apps: [] }];
    const { dockUI, updates } = dockWith(folders);

    assertTrue(await useImageAsFolderIcon(dockUI, 'games', work.picked, work.icons));

    const [copied] = listed(work.icons);
    assertTrue(/^folder_icon_games_\d+\.png$/.test(copied), `${copied}: named after the folder, extension in lower case:`);
    const iconPath = GLib.build_filenamev([work.icons, copied]);
    assertEqual(new TextDecoder().decode(GLib.file_get_contents(iconPath)[1]), 'picture');
    assertDeepEqual(updates, [{ id: 'games', name: undefined, icon: iconPath }]);
    assertEqual(folders[0].icon, 'folder', 'the other folder:');
}));

test('Folder icon: the picture the folder had before is removed', () => withWorkDir(async work => {
    const oldIcon = GLib.build_filenamev([work.icons, 'folder_icon_games_1.png']);
    GLib.file_set_contents(oldIcon, 'old picture');
    const { dockUI } = dockWith([{ id: 'games', name: 'Games', icon: oldIcon, apps: [] }]);

    assertTrue(await useImageAsFolderIcon(dockUI, 'games', work.picked, work.icons));

    assertTrue(await until(() => !GLib.file_test(oldIcon, GLib.FileTest.EXISTS)), 'old picture gone:');
    assertEqual(listed(work.icons).length, 1);
}));

test('Folder icon: a folder deleted while the picture was chosen gets nothing and leaves no copy', () => withWorkDir(async work => {
    const { dockUI, updates } = dockWith([{ id: 'other', name: 'Other', icon: 'folder', apps: [] }]);

    assertFalse(await useImageAsFolderIcon(dockUI, 'games', work.picked, work.icons));

    assertDeepEqual(updates, []);
    assertTrue(await until(() => listed(work.icons).length === 0), 'no copy left:');
}));

test('Folder icon: a dock torn down while the picture was chosen gets nothing and leaves no copy', () => withWorkDir(async work => {

    assertFalse(await useImageAsFolderIcon({ folderManager: null }, 'games', work.picked, work.icons));

    assertTrue(await until(() => listed(work.icons).length === 0), 'no copy left:');
}));

test('Folder icon: a picture that cannot be read changes nothing and the caller is told', () => withWorkDir(async work => {
    const { dockUI, updates } = dockWith([{ id: 'games', name: 'Games', icon: 'folder', apps: [] }]);
    let failure = null;

    try {
        await useImageAsFolderIcon(dockUI, 'games', GLib.build_filenamev([work.dir, 'missing.png']), work.icons);
    } catch (e) {
        failure = e;
    }

    assertTrue(failure instanceof GLib.Error, 'the failure reaches the caller:');
    assertDeepEqual(updates, []);
    assertDeepEqual(listed(work.icons), []);
}));
