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


import Clutter from 'gi://Clutter';

import { dockState } from '../../core/DockState.js';
import { isActorAlive } from '../../core/Utils.js';


/**
 * GNOME lets the copy under the pointer fly back to where the icon was, but the icon is back in its
 * place already. Its opacity does not hide the copy, since that animation fades it in again.
 */
export function hideDragCopy(draggable) {
    if (isActorAlive(draggable._dragActor)) draggable._dragActor.hide();
}

/**
 * Escape ends a drag while the button is still down. Letting go of it afterwards must not click
 * what has come under the pointer by then.
 */
export function ignoreNextRelease(dockUI) {
    const owner = dockUI._releaseGuard;
    dockState(dockUI.actor).pressStartedOnDock = false;

    global.stage.disconnectObject(owner);
    global.stage.connectObject('captured-event', (_stage, event) => {
        const type = event.type();
        if (type !== Clutter.EventType.BUTTON_PRESS && type !== Clutter.EventType.BUTTON_RELEASE) return Clutter.EVENT_PROPAGATE;

        global.stage.disconnectObject(owner);
        return type === Clutter.EventType.BUTTON_RELEASE ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
    }, owner);
}
