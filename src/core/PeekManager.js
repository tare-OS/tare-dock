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


import St from 'gi://St';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Clutter from 'gi://Clutter';

import { isActorAlive } from './Utils.js';
import { Settings } from './SettingsManager.js';
import { TimeoutTracker } from './TimeoutTracker.js';
import { Perf } from './Perf.js';


const DEFAULT_PEEK_SPEED = 1000;
const HIDE_DELAY_MS = 80;

export default class PeekManager {
    constructor(dockUI, overlayActor) {
        this.dockUI = dockUI;
        this.settings = dockUI.settings;
        this.timers = new TimeoutTracker();
        this._peekTimer = null;
        this._isPeeking = false;
        this._currentTarget = null;
        this._shownTarget = null;
        this._hideTimer = null;
        this._pendingClone = null;
        this._handOffLaterId = 0;

        this.bigPreviewContainer = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            reactive: false,
            opacity: 0
        });

        overlayActor.add_child(this.bigPreviewContainer);

        if (this.dockUI && this.dockUI.actor) {
            const sibling = this.dockUI.actor;
            const dockParent = sibling.get_parent();
            if (dockParent && dockParent === overlayActor) {
                overlayActor.set_child_below_sibling(this.bigPreviewContainer, sibling);
            } else {
                overlayActor.set_child_at_index(this.bigPreviewContainer, 0);
            }
        }
    }

    startPeek(targetWin) {
        if (!targetWin) return;

        if (this._hideTimer) {
            this.timers.remove(this._hideTimer);
            this._hideTimer = null;
        }

        if (this._currentTarget === targetWin) {
            // While another window's preview still fades out to make room, it must not be brought back.
            if (!this._pendingClone && isActorAlive(this.bigPreviewContainer) && this.bigPreviewContainer.opacity < 255) {
                this.bigPreviewContainer.remove_all_transitions();
                this.bigPreviewContainer.ease({
                    opacity: 255,
                    duration: 180,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD
                });
            }
            return;
        }

        this._currentTarget = targetWin;
        this._swapPreview(targetWin);

        const peekEnabled = Settings.peekEffect;
        if (!peekEnabled) return;

        if (this._peekTimer) {
            this.timers.remove(this._peekTimer);
            this._peekTimer = null;
        }

        if (this._isPeeking) return;

        this._peekTimer = this.timers.addTimeout(GLib.PRIORITY_DEFAULT, 0, () => {
            this._peekTimer = null;
            this._isPeeking = true;
            this._ghostWindows(28, this._getPeekSpeed() * 0.52, Clutter.AnimationMode.EASE_IN_OUT_SINE);
            return GLib.SOURCE_REMOVE;
        });
    }

    stopPeek() {
        if (this._hideTimer) this.timers.remove(this._hideTimer);

        this._hideTimer = this.timers.addTimeout(GLib.PRIORITY_DEFAULT, HIDE_DELAY_MS, () => {
            this._hideTimer = null;
            this._currentTarget = null;
            this._hideBigPreview();

            if (this._peekTimer) {
                this.timers.remove(this._peekTimer);
                this._peekTimer = null;
            }

            if (this._isPeeking) {
                this._isPeeking = false;
                this._ghostWindows(255, this._getPeekSpeed() * 0.38, Clutter.AnimationMode.EASE_OUT_SINE);
            }

            return GLib.SOURCE_REMOVE;
        });
    }

    // The previewed window was activated. The preview already shows it where it
    // is, so the window takes over with nothing to animate: it is opaque at once,
    // and the preview goes once the window is shown and raised under it. Returns
    // whether a preview of this window was on screen.
    handOff(targetWin) {
        const container = this.bigPreviewContainer;
        if (this._shownTarget !== targetWin || !isActorAlive(container)) return false;

        if (this._hideTimer) {
            this.timers.remove(this._hideTimer);
            this._hideTimer = null;
        }
        if (this._peekTimer) {
            this.timers.remove(this._peekTimer);
            this._peekTimer = null;
        }
        this._currentTarget = null;

        if (this._isPeeking) {
            this._isPeeking = false;
            this._ghostWindows(255, this._getPeekSpeed() * 0.38, Clutter.AnimationMode.EASE_OUT_SINE);

            const windowActor = targetWin.get_compositor_private();
            if (windowActor) {
                windowActor.remove_transition('opacity');
                windowActor.opacity = 255;
            }
        }

        // Mutter shows and restacks windows before the next redraw, ahead of
        // this callback, so the preview covers the window until then.
        container.remove_all_transitions();
        container.opacity = 255;
        this._cancelHandOff();
        this._handOffLaterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._handOffLaterId = 0;
            if (isActorAlive(this.bigPreviewContainer)) {
                this.bigPreviewContainer.remove_all_transitions();
                this.bigPreviewContainer.opacity = 0;
                this.bigPreviewContainer.hide();
                this.bigPreviewContainer.destroy_all_children();
                this._shownTarget = null;
            }
            return GLib.SOURCE_REMOVE;
        });

        return true;
    }

    _cancelHandOff() {
        if (!this._handOffLaterId) return;
        global.compositor.get_laters().remove(this._handOffLaterId);
        this._handOffLaterId = 0;
    }

    _getPeekSpeed() {
        const val = Settings.peekAnimationSpeed;
        return val > 0 ? val : DEFAULT_PEEK_SPEED;
    }

    _ghostWindows(targetOpacity, duration, mode) {
        global.get_window_actors().forEach(wa => {
            if (!wa.get_meta_window()) return;
            wa.ease({
                opacity: targetOpacity,
                duration,
                mode
            });
        });
    }

    // The preview stands where the window is, at its real size, so activating the
    // window changes nothing on screen. A window actor spans the buffer rect:
    // the frame plus the shadow margin the window draws around itself.
    _swapPreview(win) {
        const compPrivate = win.get_compositor_private();
        if (!compPrivate) return;

        const container = this.bigPreviewContainer;
        if (!isActorAlive(container)) return;

        const rect = win.get_buffer_rect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const clone = new Clutter.Clone({
            source: compPrivate,
            reactive: false
        });
        clone.set_size(rect.width, rect.height);

        if (this._pendingClone && isActorAlive(this._pendingClone)) this._pendingClone.destroy();
        this._pendingClone = clone;
        this._cancelHandOff();

        const show = () => {
            this._pendingClone = null;
            container.destroy_all_children();
            container.add_child(clone);
            container.show();
            this._shownTarget = win;
            if (Perf.enabled) {
                Perf.gauge('peek.clones', 1);
                clone.connect('destroy', () => Perf.gauge('peek.clones', -1));
            }
            container.set_position(rect.x, rect.y);
            container.set_size(rect.width, rect.height);
            container.ease({
                opacity: 255,
                duration: this._getPeekSpeed(),
                mode: Clutter.AnimationMode.EASE_OUT_QUINT
            });
        };

        container.remove_all_transitions();

        if (container.opacity <= 50) {
            container.opacity = 0;
            show();
            return;
        }

        container.ease({
            opacity: 0,
            duration: 160,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                if (this._pendingClone !== clone) return;

                if (this._currentTarget && isActorAlive(this.bigPreviewContainer)) {
                    show();
                    return;
                }
                this._pendingClone = null;
                if (isActorAlive(clone)) clone.destroy();
            }
        });
    }

    _hideBigPreview() {
        if (!isActorAlive(this.bigPreviewContainer)) return;
        this.bigPreviewContainer.remove_all_transitions();
        this.bigPreviewContainer.ease({
            opacity: 0,
            duration: this._getPeekSpeed() * 0.38,
            mode: Clutter.AnimationMode.EASE_IN_QUINT,
            // An attached clone keeps its window drawing at full rate, even when other windows cover it.
            // The container is hidden too: GNOME's drags count see-through actors, and it would take
            // whatever is dropped where the window was, such as an app on another in the app grid.
            onComplete: () => {
                if (!isActorAlive(this.bigPreviewContainer)) return;
                this.bigPreviewContainer.hide();
                this.bigPreviewContainer.destroy_all_children();
                this._shownTarget = null;
            }
        });
    }

    destroy() {
        if (this._hideTimer) {
            this.timers.remove(this._hideTimer);
            this._hideTimer = null;
        }
        if (this._peekTimer) {
            this.timers.remove(this._peekTimer);
            this._peekTimer = null;
        }

        this.timers.destroy();
        this._cancelHandOff();

        if (this._isPeeking) {
            this._ghostWindows(255, 200, Clutter.AnimationMode.EASE_OUT_QUAD);
            this._isPeeking = false;
        }

        if (this._pendingClone) {
            if (isActorAlive(this._pendingClone)) {
                this._pendingClone.destroy();
            }
            this._pendingClone = null;
        }

        if (this.bigPreviewContainer) {
            if (isActorAlive(this.bigPreviewContainer)) {
                this.bigPreviewContainer.remove_all_transitions();
                this.bigPreviewContainer.destroy();
            }
            this.bigPreviewContainer = null;
        }
    }
}