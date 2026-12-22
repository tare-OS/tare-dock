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
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { ShellMountOperation } from 'resource:///org/gnome/shell/ui/shellMountOperation.js';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';

import { getVisibleMounts } from '../../core/Mounts.js';
import { createMenuItem, addSeparator } from './ContextMenuItems.js';
import { getRemovalActions, getFormatDevice, removeDrive } from '../../core/DriveActions.js';


const DISKS_COMMAND = 'gnome-disks';
const SETTINGS_APP_ID = 'org.gnome.Settings.desktop';

function removalLabel(action, mount) {
    if (action === 'eject') return _('Eject');
    if (action === 'unmount') return _('Unmount');

    switch (mount.get_drive().get_start_stop_type()) {
        case Gio.DriveStartStopType.SHUTDOWN: return _('Safely Remove Drive');
        case Gio.DriveStartStopType.NETWORK: return _('Disconnect Drive');
        case Gio.DriveStartStopType.MULTIDISK: return _('Stop Multi-disk Device');
        case Gio.DriveStartStopType.PASSWORD: return _('Lock Device');
        default: return _('Stop');
    }
}

function removalErrorTitle(action, name) {
    if (action === 'eject') return _('Unable to eject “%s”').format(name);
    if (action === 'unmount') return _('Unable to unmount “%s”').format(name);
    return _('Unable to stop “%s”').format(name);
}

function remove(mount, action) {
    const title = removalErrorTitle(action, mount.get_name());
    // Shows GNOME Shell's own dialogs when the drive is in use, and its notice when it is safe to unplug.
    const operation = new ShellMountOperation(mount);
    removeDrive(mount, action, operation.mountOp, e => {
        operation.close();
        Main.notifyError(title, e.message);
    });
}

// Opens the format dialog of the Disks app. Nothing is formatted until the user confirms there.
function openFormatDialog(device) {
    try {
        Gio.AppInfo.create_from_commandline(
            `${DISKS_COMMAND} --block-device ${GLib.shell_quote(device)} --format-device`,
            null,
            Gio.AppInfoCreateFlags.SUPPORTS_STARTUP_NOTIFICATION
        ).launch([], global.create_app_launch_context(0, -1));
    } catch (e) {
        Main.notifyError(_('Unable to launch app'), e.message);
    }
}

// Lets the window that opens take the focus.
function activationToken(appInfo) {
    return (appInfo && global.create_app_launch_context(0, -1).get_startup_notify_id(appInfo, [])) || '';
}

function callService(name, path, iface, method, params) {
    Gio.DBus.session.call(name, path, iface, method, params, null, Gio.DBusCallFlags.NONE, -1, null, (connection, res) => {
        try {
            connection.call_finish(res);
        } catch (e) {
            Main.notifyError(_('Unable to launch app'), e.message);
        }
    });
}

function showProperties(uri) {
    const token = activationToken(Gio.AppInfo.get_default_for_type('inode/directory', false));
    callService('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1',
        'ShowItemProperties', new GLib.Variant('(ass)', [[uri], token]));
}

function openTrashSettings(settingsApp) {
    const page = new GLib.Variant('(sav)', ['privacy', [new GLib.Variant('s', 'usage')]]);
    const token = new GLib.Variant('s', activationToken(settingsApp.get_app_info()));
    callService('org.gnome.Settings', '/org/gnome/Settings', 'org.gtk.Actions',
        'Activate', new GLib.Variant('(sava{sv})', ['launch-panel', [page], { 'activation-token': token }]));
}

function addItem(contextMenu, label, onClick) {
    contextMenu.panel.add_child(createMenuItem(label, () => {
        contextMenu.hide();
        onClick();
    }, false, contextMenu));
}

function attachDriveActions(contextMenu, mountUri) {
    const mount = getVisibleMounts(Gio.VolumeMonitor.get()).find(candidate => candidate.get_root().get_uri() === mountUri);
    if (!mount) return;

    const removals = getRemovalActions(mount);
    const device = GLib.find_program_in_path(DISKS_COMMAND) ? getFormatDevice(mount) : null;
    for (const action of removals) addItem(contextMenu, removalLabel(action, mount), () => remove(mount, action));
    if (device) addItem(contextMenu, _('Format…'), () => openFormatDialog(device));
    if (removals.length > 0 || device) addSeparator(contextMenu.panel);
}

export function attachTrashSettings(contextMenu) {
    const settingsApp = Shell.AppSystem.get_default().lookup_app(SETTINGS_APP_ID);
    if (settingsApp) addItem(contextMenu, _('Trash Settings…'), () => openTrashSettings(settingsApp));
}

export function attachPlaceActions(contextMenu) {
    const button = contextMenu.buttonActor;
    if (!button) return;

    if (button._mountUri) attachDriveActions(contextMenu, button._mountUri);
    const uri = button._mountUri || button._placeUri;
    if (uri) addItem(contextMenu, _('Properties'), () => showProperties(uri));
}
