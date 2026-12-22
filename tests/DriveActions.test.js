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

import { test, assertEqual, assertDeepEqual } from './lib/assert.js';
import { getRemovalActions, getFormatDevice, removeDrive } from '../src/core/DriveActions.js';


// Stands in for a GMount, GVolume or GDrive: real ones need hardware. Records how it is removed.
function device({ canEject = false, canUnmount = false, canStop = false, removable = false, path = '/dev/sdz1', root = null, volume = null, drive = null, error = null } = {}) {
    const calls = [];
    const start = name => (flags, operation, _cancellable, done) => {
        calls.push({ name, flags, operation });
        done(self, 'result');
    };
    const finish = () => {
        if (error) throw error;
        return true;
    };
    const self = {
        calls,
        can_eject: () => canEject,
        can_unmount: () => canUnmount,
        can_stop: () => canStop,
        is_removable: () => removable,
        get_identifier: () => path,
        get_activation_root: () => root,
        get_volume: () => volume,
        get_drive: () => drive,
        eject_with_operation: start('eject'),
        eject_with_operation_finish: finish,
        unmount_with_operation: start('unmount'),
        unmount_with_operation_finish: finish,
        stop: start('stop'),
        stop_finish: finish,
    };
    return self;
}

test('drive actions: a USB stick offers Eject and no separate Unmount', () => {
    const drive = device({ canEject: true });
    assertDeepEqual(getRemovalActions(device({ canEject: true, canUnmount: true, drive })), ['eject']);
});

test('drive actions: a partition that cannot be ejected offers Unmount', () => {
    assertDeepEqual(getRemovalActions(device({ canUnmount: true, drive: device() })), ['unmount']);
});

test('drive actions: a network share without a drive offers Unmount', () => {
    assertDeepEqual(getRemovalActions(device({ canUnmount: true })), ['unmount']);
});

test('drive actions: a drive that powers off offers Stop instead of Unmount', () => {
    assertDeepEqual(getRemovalActions(device({ canUnmount: true, drive: device({ canStop: true }) })), ['stop']);
});

test('drive actions: a mount that cannot be removed offers nothing', () => {
    assertDeepEqual(getRemovalActions(device()), []);
});

test('format: a removable disk gives its device path', () => {
    const mount = device({ volume: device({ path: '/dev/sdz1' }), drive: device({ removable: true }) });
    assertEqual(getFormatDevice(mount), '/dev/sdz1');
});

test('format: an internal disk is never offered', () => {
    assertEqual(getFormatDevice(device({ volume: device(), drive: device({ removable: false }) })), null);
});

test('format: a phone is never offered', () => {
    const phone = device({ root: Gio.File.new_for_uri('mtp://phone/') });
    assertEqual(getFormatDevice(device({ volume: phone, drive: device({ removable: true }) })), null);
});

test('format: a network share is never offered', () => {
    assertEqual(getFormatDevice(device()), null);
});

test('remove drive: ejects through the drive when the mount itself cannot', () => {
    const drive = device({ canEject: true });
    const mount = device({ canUnmount: true, drive });
    removeDrive(mount, 'eject', 'operation', () => {});
    assertDeepEqual([mount.calls.length, drive.calls.map(call => call.name)], [0, ['eject']]);
});

test('remove drive: never forces, so open files are not cut off', () => {
    const mount = device({ canUnmount: true });
    removeDrive(mount, 'unmount', 'operation', () => {});
    assertDeepEqual(mount.calls, [{ name: 'unmount', flags: Gio.MountUnmountFlags.NONE, operation: 'operation' }]);
});

test('remove drive: stops the drive, not the mount', () => {
    const drive = device({ canStop: true });
    removeDrive(device({ drive }), 'stop', 'operation', () => {});
    assertDeepEqual(drive.calls.map(call => call.name), ['stop']);
});

test('remove drive: reports a failure', () => {
    const errors = [];
    const error = new Gio.IOErrorEnum({ code: Gio.IOErrorEnum.BUSY, message: 'busy' });
    removeDrive(device({ canUnmount: true, error }), 'unmount', 'operation', e => errors.push(e.message));
    assertDeepEqual(errors, ['busy']);
});

test('remove drive: stays quiet when the user already saw a dialog about it', () => {
    const errors = [];
    const error = new Gio.IOErrorEnum({ code: Gio.IOErrorEnum.FAILED_HANDLED, message: 'cancelled' });
    removeDrive(device({ canUnmount: true, error }), 'unmount', 'operation', e => errors.push(e.message));
    assertDeepEqual(errors, []);
});
