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

import { userDataDir } from '../../core/DataPaths.js';


let activePicker = null;

export function iconConfigDir(_dockUI) {
    const dir = userDataDir('icon');
    GLib.mkdir_with_parents(dir, 0o755);
    return dir;
}

export function deleteCustomFolderIcon(dockUI, icon, cancellable = null, iconDir = iconConfigDir(dockUI)) {
    if (!icon || !icon.startsWith(`${iconDir}/`)) return;

    Gio.File.new_for_path(icon).delete_async(GLib.PRIORITY_DEFAULT, cancellable, () => {});
}

/**
 * Copies a picture into the icon folder and makes it the icon of a dock folder.
 * It works from the dock and the folder's id alone: the folder menu that asked
 * for the picture closes before one is chosen, so nothing of it can be used here.
 *
 * @returns {Promise<boolean>} whether the folder got the picture; rejected when
 *     the picture could not be copied
 */
export function useImageAsFolderIcon(dockUI, folderId, pickedPath, iconDir = iconConfigDir(dockUI)) {
    const ext = pickedPath.split('.').pop().toLowerCase();
    const destPath = GLib.build_filenamev([iconDir, `folder_icon_${folderId}_${Date.now()}.${ext}`]);
    const dest = Gio.File.new_for_path(destPath);

    return new Promise((resolve, reject) => {
        Gio.File.new_for_path(pickedPath).copy_async(dest, Gio.FileCopyFlags.OVERWRITE, GLib.PRIORITY_DEFAULT, null, null, (file, res) => {
            try {
                file.copy_finish(res);
            } catch (e) {
                reject(e);
                return;
            }

            // The folder may have been deleted, or the dock torn down, while the picture was chosen.
            const manager = dockUI.folderManager;
            const folder = manager ? manager.getFolders().find(f => f.id === folderId) : null;
            if (!folder) {
                dest.delete_async(GLib.PRIORITY_DEFAULT, null, () => {});
                resolve(false);
                return;
            }

            const oldIcon = folder.icon;
            manager.updateFolder(folderId, undefined, destPath);
            deleteCustomFolderIcon(dockUI, oldIcon, null, iconDir);
            resolve(true);
        });
    });
}

export function pickIconImage(title, onPicked) {
    cancelIconPicker();

    const cancellable = new Gio.Cancellable();
    const proc = Gio.Subprocess.new([
        'zenity', '--file-selection', `--title=${title}`,
        '--file-filter=Images | *.png *.svg *.ico *.jpg *.jpeg'
    ], Gio.SubprocessFlags.STDOUT_PIPE);
    activePicker = { proc, cancellable };

    proc.communicate_utf8_async(null, cancellable, (p, res) => {
        if (activePicker && activePicker.proc === p) activePicker = null;

        let stdout;
        try {
            [, stdout] = p.communicate_utf8_finish(res);
        } catch (e) {
            if (!cancellable.is_cancelled()) console.error('[Tare Dock] Folder icon picker failed:', e);
            return;
        }

        const path = stdout.trim();
        if (path) onPicked(path);
    });
}

export function cancelIconPicker() {
    if (activePicker) {
        activePicker.cancellable.cancel();
        activePicker.proc.force_exit();
        activePicker = null;
    }
}