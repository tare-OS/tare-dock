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
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import { gettext as _ } from 'resource:///org/gnome/shell/extensions/extension.js';

import { isActorAlive } from '../core/Utils.js';
import { Settings } from '../core/SettingsManager.js';
import { SlotKind, isRunningAreaDrop } from '../core/DropZone.js';
import { playTrashEffect } from './effects/TrashEffect.js';
import { resetMagnification } from './magnifier/MagnifierReset.js';
import { applyRealtimeFrame } from './magnifier/MagnifierFrameEngine.js';
import { getDockButtons, getFixedSlots } from './magnifier/MagnifierMath.js';
import { stopDragLoop, startDragLoop } from './magnifier/MagnifierDragLoop.js';
import { hideDragCopy, ignoreNextRelease } from './shared/CancelledDrag.js';
import { ensureExternalDrop, dockOrderKeys, dockSlots, isSlotButton, saveDockLayout, sourceDelegate } from './ExternalDrop.js';
import { dockState } from '../core/DockState.js';


const DRAG_SWAP_THROTTLE_MS = 60;
const REORDER_SLIDE_MS = 200;
let lastSwapTime = 0;

function _isVerticalDock(dockUI) {
    return dockUI.dockPosition === 'LEFT' || dockUI.dockPosition === 'RIGHT';
}

// Goes by where the icons rest, not by where the zoom shows them: that lags behind the pointer.
function _closestToPointer(buttons, box, isVertical) {
    // Gives the icons their places after a swap in this same frame.
    box.get_allocation_box();
    const [px, py] = global.get_pointer();
    const [, lx, ly] = box.transform_stage_point(px, py);
    const cursor = isVertical ? ly : lx;
    let closest = -1;
    let minDiff = Infinity;

    buttons.forEach((b, i) => {
        const diff = Math.abs((isVertical ? b.y + b.height / 2 : b.x + b.width / 2) - cursor);
        if (diff < minDiff) {
            minDiff = diff;
            closest = i;
        }
    });
    return closest;
}

export function moveWithSlide(box, moved, index, isVertical) {
    const prop = isVertical ? 'translation_y' : 'translation_x';
    const transitionName = isVertical ? 'translation-y' : 'translation-x';
    const children = box.get_children();
    const before = children.map(c => (isVertical ? c.y : c.x));

    box.set_child_at_index(moved, index);
    box.get_allocation_box();

    children.forEach((c, i) => {
        if (c === moved) return;
        const delta = before[i] - (isVertical ? c.y : c.x);
        if (Math.abs(delta) < 1) return;

        c.remove_transition(transitionName);
        c[prop] += delta;
        c.ease({ [prop]: 0, duration: REORDER_SLIDE_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC });
    });
}

function _moveIcon(btn, index, dockUI) {
    if (Settings.hoverZoom) dockUI.boxActor.set_child_at_index(btn, index);
    else moveWithSlide(dockUI.boxActor, btn, index, _isVerticalDock(dockUI));
    dockState(dockUI.actor).fixedSlots = null;
    dockState(dockUI.actor).structureChanged = true;
}

function _swapToPointer(draggedBtn, dockUI) {
    const buttons = getDockButtons(dockUI.actor).filter(isSlotButton);
    const draggedIndex = buttons.indexOf(draggedBtn);
    if (draggedIndex === -1) return;

    const closestIndex = _closestToPointer(buttons, dockUI.boxActor, _isVerticalDock(dockUI));
    if (closestIndex === -1 || closestIndex === draggedIndex) return;

    _moveIcon(draggedBtn, dockUI.boxActor.get_children().indexOf(buttons[closestIndex]), dockUI);
    lastSwapTime = Date.now();
}

function _cancelQueuedSwap(dockUI) {
    if (dockUI._swapTimeoutId && dockUI.registry) dockUI.registry.remove(dockUI._swapTimeoutId);
    dockUI._swapTimeoutId = 0;
}

// The pointer can come to rest before the next swap is allowed, and nothing would ask for it then.
function _queueSwap(draggedBtn, dockUI, delay) {
    if (dockUI._swapTimeoutId) return;
    dockUI._swapTimeoutId = dockUI.registry.addTimeout(GLib.PRIORITY_DEFAULT, delay, () => {
        dockUI._swapTimeoutId = 0;
        const isMoving = dockState(dockUI.actor).isDragging && !dockUI.actor._mergeDropActive;
        if (isMoving && isActorAlive(draggedBtn)) _swapToPointer(draggedBtn, dockUI);
        return GLib.SOURCE_REMOVE;
    });
}

function _sourceButton(source) {
    const delegate = sourceDelegate(source);
    return delegate.button || (source && source.button) || (source && source.get_parent ? source : null);
}

function _sourceId(source) {
    const delegate = sourceDelegate(source);
    const srcApp = delegate.app || (source && source.app) || null;
    if (delegate.appId) return delegate.appId;
    if (srcApp && srcApp.get_id) return srcApp.get_id();
    const srcBtn = _sourceButton(source);
    if (srcBtn && srcBtn._isFolder && srcBtn._folderData) return srcBtn._folderData.id;
    return null;
}

function _setMergeHint(btn, dockUI) {
    if (!isActorAlive(btn)) return;
    const mainActor = dockUI.actor;

    if (mainActor._mergeTargetButton && mainActor._mergeTargetButton !== btn) {
        _clearMergeHint(mainActor._mergeTargetButton, dockUI);
    }

    mainActor._mergeDropActive = true;
    mainActor._mergeTargetButton = btn;

    if (!btn._mergeHintApplied) {
        btn._mergeHintApplied = true;
        btn._mergeHintStyle = btn.get_style ? btn.get_style() : null;
        if (btn.set_style) {
            btn.set_style('background-color: rgba(255, 255, 255, 0.16); border-radius: 10px; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.34); transition-duration: 200ms;');
        }
    }
}

function _clearMergeHint(btn, dockUI) {
    if (!isActorAlive(btn)) return;
    if (btn._mergeHintApplied) {
        btn._mergeHintApplied = false;
        if (btn.set_style) {
            btn.set_style(`${btn._mergeHintStyle || ''} transition-duration: 200ms;`);
        }
        btn._mergeHintStyle = null;
        btn._wantsToMerge = false;
        btn._reorderWaitTime = null;
    }

    const mainActor = dockUI && dockUI.actor;
    if (mainActor && (!btn || mainActor._mergeTargetButton === btn)) {
        mainActor._mergeDropActive = false;
        mainActor._mergeTargetButton = null;
    }
}

function _keepInRunningArea(app, btn, dockUI) {
    if (btn._isFolder || app.get_state() !== Shell.AppState.RUNNING) return false;

    const { appManager } = dockUI;
    const appId = app.get_id();
    const slots = dockSlots(dockUI);
    const movedIndex = slots.findIndex(slot => slot.key === appId);
    const kinds = slots.map(slot => slot.kind);
    if (!isRunningAreaDrop(kinds, movedIndex, appManager.hasApp(app), appManager.isPinnedByDrag(app))) return false;

    const runningOrder = slots
        .filter(slot => slot.key === appId || slot.kind === SlotKind.RUNNING)
        .map(slot => slot.key);
    appManager.moveToRunningArea(app, runningOrder);
    return true;
}

export function applyIconFilter(actor) {
    if (!actor || !isActorAlive(actor)) return;

    if (actor.set_content_scaling_filters) {
        actor.set_content_scaling_filters(
            Clutter.ScalingFilter.TRILINEAR,
            Clutter.ScalingFilter.LINEAR
        );
    }

    if (actor.get_children) {
        actor.get_children().forEach(child => applyIconFilter(child));
    }
}

export function setupDragAndDrop(btn, app, dockUI) {
    if (Settings.lockIcons) return;
    if (app && app.is_module) return;

    const externalDrop = ensureExternalDrop(dockUI);

    btn.connectObject('button-press-event', () => {
        btn._wasDragged = false;
        return Clutter.EVENT_PROPAGATE;
    }, btn);

    btn._delegate = {
        app,
        isFolder: btn._isFolder || false,
        folderData: btn._folderData || null,
        button: btn,
        get_parent: () => (btn.get_parent ? btn.get_parent() : null),

        getDragActor: () => {
            const icon = btn.get_child();
            const clone = new Clutter.Clone({ source: icon });
            clone.reactive = false;
            return clone;
        },
        getDragActorSource: () => btn,

        _handleMergeOrDrop: function (source) {
            const sourceBtn = _sourceButton(source);
            if (btn._wantsToMerge && sourceBtn) {
                const isDraggedFolder = sourceBtn._isFolder || sourceDelegate(source).isFolder;
                const draggedId = (isDraggedFolder && sourceBtn._folderData) ? sourceBtn._folderData.id : _sourceId(source);

                if (!isDraggedFolder && draggedId && dockUI.folderManager) {
                    if (btn._isFolder) {
                        dockUI.folderManager.addAppToFolder(btn._folderData.id, draggedId);
                    } else {
                        const targetAppId = (app && app.get_id) ? app.get_id() : null;
                        if (targetAppId && targetAppId !== draggedId) {
                            const folderId = dockUI.folderManager.createFolder(_('New Folder'), 'folder', targetAppId);
                            dockUI.folderManager.addAppToFolder(folderId, targetAppId);
                            dockUI.folderManager.addAppToFolder(folderId, draggedId);
                        }
                    }
                }

                _clearMergeHint(btn, dockUI);
                sourceBtn._wasMerged = true;
                dockUI.queueRender('incremental');
                return true;
            }
            _clearMergeHint(btn, dockUI);
            return true;
        },

        acceptDrop: function (source) {
            if (externalDrop.isExternal(source)) return false;
            return this._handleMergeOrDrop(source);
        },

        handleDragOver: (source) => {
            if (externalDrop.isExternal(source)) return DND.DragMotionResult.CONTINUE;

            const sourceBtn = _sourceButton(source);
            if (!sourceBtn) return DND.DragMotionResult.MOVE_DROP;

            const draggedBtn = sourceBtn;
            const isDraggedFolder = draggedBtn._isFolder;
            const isTargetFolder = btn._isFolder;

            const draggedId = (isDraggedFolder && draggedBtn._folderData) ? draggedBtn._folderData.id : _sourceId(source);
            const targetId = isTargetFolder ? btn._folderData.id : (app && app.get_id ? app.get_id() : null);

            const [, , mods] = global.get_pointer();
            const isCtrlPressed = (mods & Clutter.ModifierType.CONTROL_MASK) !== 0;
            const canMerge = (!isDraggedFolder && targetId && draggedId && draggedId !== targetId);

            if (isCtrlPressed) {
                if (canMerge) {
                    if (!btn._wantsToMerge) {
                        if (dockUI.actor._mergeTargetButton && dockUI.actor._mergeTargetButton !== btn) {
                            _clearMergeHint(dockUI.actor._mergeTargetButton, dockUI);
                        }
                        btn._wantsToMerge = true;
                        _setMergeHint(btn, dockUI);
                    }
                    return DND.DragMotionResult.COPY_DROP;
                } else {
                    if (btn._wantsToMerge) _clearMergeHint(btn, dockUI);
                    return DND.DragMotionResult.CONTINUE;
                }
            }

            const wait = lastSwapTime + DRAG_SWAP_THROTTLE_MS - Date.now();
            if (wait > 0) _queueSwap(draggedBtn, dockUI, wait);
            else _swapToPointer(draggedBtn, dockUI);

            return DND.DragMotionResult.MOVE_DROP;
        }
    };

    const draggable = DND.makeDraggable(btn, {
        restoreOnSuccess: false,
        manualMode: false
    });

    let dragFinished = true;
    let isReleased = false;
    let startIndex = -1;
    // GNOME calls a drag cancelled for Escape and for a drop that nothing took. Its drag monitors
    // are only told of a drop, so that is how the two are told apart.
    const releaseMonitor = {
        dragDrop: () => {
            isReleased = true;
            return DND.DragDropResult.CONTINUE;
        },
    };

    draggable.connect('drag-cancelled', () => {
        hideDragCopy(draggable);
        finishDrag();
    });

    draggable.connect('drag-begin', () => {
        dragFinished = false;
        isReleased = false;
        startIndex = dockUI.boxActor.get_children().indexOf(btn);
        DND.addDragMonitor(releaseMonitor);
        btn._wasDragged = true;
        btn.opacity = 0;
        const mainActor = dockUI.actor;
        dockState(mainActor).isDragging = true;
        mainActor._mergeDropActive = false;
        mainActor._mergeTargetButton = null;

        if (dockUI.autoHideManager) {
            dockUI.autoHideManager.show();
        }

        const isVertical = _isVerticalDock(dockUI);
        const allBtns = getDockButtons(mainActor);

        dockState(mainActor).fixedSlots = null;
        getFixedSlots(mainActor, isVertical, allBtns);

        allBtns.forEach(b => {
            if (b.remove_all_transitions) b.remove_all_transitions();
            b._flipOffset = 0;
            b._flipStartTime = null;
        });
        if (Settings.hoverZoom) startDragLoop(mainActor, isVertical, dockUI.settings);
    });

    draggable.connect('drag-end', () => {
        if (draggable._dragActor && isActorAlive(draggable._dragActor)) {
            draggable._dragActor.opacity = 0;
            draggable._dragActor.destroy();
        }
        finishDrag();
    });

    function finishDrag() {
        if (dragFinished) return;
        dragFinished = true;
        DND.removeDragMonitor(releaseMonitor);
        _cancelQueuedSwap(dockUI);
        // The dock was switched off during the drag, for one by the lock screen.
        if (!isActorAlive(dockUI.boxActor)) return;

        const mainActor = dockUI.actor;
        dockState(mainActor).isDragging = false;
        dockState(mainActor).lastIconClickTime = Date.now();

        if (mainActor._mergeTargetButton) {
            _clearMergeHint(mainActor._mergeTargetButton, dockUI);
        }

        stopDragLoop(mainActor);

        const [px, py] = global.get_pointer();
        const [bx, by] = dockUI.boxActor.get_transformed_position();
        const [bw, bh] = dockUI.boxActor.get_transformed_size();
        const isOutside = px < bx - 50 || px > bx + bw + 50 || py < by - 50 || py > by + bh + 50;

        const entityId = btn._isFolder ? btn._folderData.id : (app && app.get_id ? app.get_id() : null);
        const entityKey = btn._isFolder ? `folder:${entityId}` : entityId;

        const [dx, dy] = mainActor.get_transformed_position();
        const [dw, dh] = mainActor.get_transformed_size();
        const isInsideMain = px >= dx - 20 && px <= dx + dw + 20 && py >= dy - 20 && py <= dy + dh + 20;

        if (dockUI.autoHideManager) {
            dockUI.autoHideManager.setHovered(isInsideMain);
            dockUI.autoHideManager.scheduleCheck(150);
        }

        const activeMenu = dockUI.activeFolderMenu;
        if (isReleased && !btn._wasMerged && !btn._isFolder && activeMenu && activeMenu.menuContainer && isActorAlive(activeMenu.menuContainer)) {
            const [mx, my] = activeMenu.menuContainer.get_transformed_position();
            const [mw, mh] = activeMenu.menuContainer.get_transformed_size();
            const isInsideFolderBox = px >= mx - 12 && px <= mx + mw + 12 && py >= my - 12 && py <= my + mh + 12;

            if (isInsideFolderBox && activeMenu._handleExternalAppDrop) {
                if (activeMenu._handleExternalAppDrop(btn)) {
                    btn._wasMerged = true;
                }
            }
        }

        if (btn._wasMerged) {
            btn._wasMerged = false;
            // An app that went into a folder is leaving the dock. Shown again, it would be seen fading out there.
            if (!dockUI.appManager.isAppInFolder(entityId)) btn.opacity = 255;
            resetMagnification(mainActor, 180, false);
            return;
        }

        if (isReleased && isOutside && !isInsideMain && entityId) {
            dockUI._draggedOutKey = entityKey;

            if (btn._isFolder) dockUI.folderManager.deleteFolder(entityId);
            else dockUI.appManager.removeApp(app);

            btn.opacity = 0;
            if (btn._isFolder || (app && app.get_state() !== Shell.AppState.RUNNING)) {
                playTrashEffect(app, px, py, Settings.iconSize);
            }

            dockState(mainActor).lastIconClickTime = 0;
            dockState(mainActor).structureChanged = true;
            dockState(mainActor).fixedSlots = null;

            resetMagnification(mainActor, 150, true);

            dockUI.queueRender('incremental');
            return;
        }

        btn.opacity = 255;
        btn.scale_x = 1.0;
        btn.scale_y = 1.0;
        btn.translation_x = 0;
        btn.translation_y = 0;
        btn.rotation_angle_z = 0;
        btn.rotation_angle_y = 0;
        btn.rotation_angle_x = 0;
        btn._wasDragged = false;

        if (!isReleased) {
            _moveIcon(btn, startIndex, dockUI);
            ignoreNextRelease(dockUI);
        } else if (isInsideMain) {
            _swapToPointer(btn, dockUI);
        }

        if (isReleased && !_keepInRunningArea(app, btn, dockUI)) {
            if (isInsideMain && entityId && !btn._isFolder && !dockUI.appManager.hasApp(app)) {
                dockUI.appManager.pinByDrag(app);
            }
            saveDockLayout(dockUI, dockOrderKeys(dockUI.boxActor), entityKey);
        }

        dockState(mainActor).fixedSlots = null;
        dockState(mainActor).structureChanged = true;

        if (!isInsideMain) {
            resetMagnification(mainActor, 180, false);
        } else if (Settings.hoverZoom) {
            applyRealtimeFrame(mainActor, px, py, _isVerticalDock(dockUI), dockUI.settings, Date.now());
        }

        dockUI.queueRender('incremental');
    }
}