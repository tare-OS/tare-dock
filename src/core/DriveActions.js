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


function ejectTarget(mount) {
    return [mount, mount.get_volume(), mount.get_drive()].find(target => target && target.can_eject()) || null;
}

// How a mounted drive can be removed, following the rules GNOME Files uses for its sidebar:
// Unmount only shows when the drive can neither be ejected nor stopped.
export function getRemovalActions(mount) {
    const drive = mount.get_drive();
    const actions = [];
    if (ejectTarget(mount)) actions.push('eject');
    if (drive && drive.can_stop()) actions.push('stop');
    if (actions.length === 0 && mount.can_unmount()) actions.push('unmount');
    return actions;
}

// The device to hand to the Disks app, or null when formatting should not be offered.
// Files offers it for internal disks too; the dock keeps it to removable ones.
export function getFormatDevice(mount) {
    const volume = mount.get_volume();
    const drive = mount.get_drive();
    if (!volume || !drive || !drive.is_removable()) return null;

    const root = volume.get_activation_root();
    if (root && !root.is_native()) return null;
    return volume.get_identifier(Gio.VOLUME_IDENTIFIER_KIND_UNIX_DEVICE);
}

export function removeDrive(mount, action, mountOperation, onError) {
    const [target, method] = {
        eject: [ejectTarget(mount), 'eject_with_operation'],
        unmount: [mount, 'unmount_with_operation'],
        stop: [mount.get_drive(), 'stop'],
    }[action];

    target[method](Gio.MountUnmountFlags.NONE, mountOperation, null, (source, res) => {
        try {
            source[`${method}_finish`](res);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED_HANDLED)) onError(e);
        }
    });
}
