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

/**
 * Reads what the dock and the shell show at this moment, in plain values a scenario can check:
 * the icons and their places, the pinned apps and folders, which menus are open, whether the
 * dock is hidden, and the windows.
 */

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';


const MAX_FOUND = 20;

function isAlive(actor) {
    try {
        return Boolean(actor?.get_stage?.());
    } catch {
        return false;
    }
}

function roundedRect(actor) {
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/**
 * Whether someone looking at the screen can see an actor. In panel mode the dock keeps GNOME's top
 * bar alive but see-through and off the screen, so an icon left in it is mapped all the same.
 */
export function isSeen(actor) {
    if (!isAlive(actor) || !actor.mapped || actor.get_paint_opacity() === 0) return false;
    const { x, y, width, height } = roundedRect(actor);
    return width > 0 && height > 0 && x < global.stage.width && y < global.stage.height && x + width > 0 && y + height > 0;
}

/** Where an actor is on the screen, or null when it is not shown. */
function shownRect(actor) {
    return isSeen(actor) ? withMiddle(roundedRect(actor)) : null;
}

/** Where the blur behind the dock is drawn. It is a picture of its own, which has to follow the background. */
function readBlur(blur) {
    if (!isSeen(blur?.blurActor)) return null;
    const [x, y] = blur.blurActor.get_transformed_position();
    return {
        x: Math.round(x + blur._pad), y: Math.round(y + blur._pad),
        width: Math.round(blur._effect._mw), height: Math.round(blur._effect._mh),
    };
}

function withMiddle(rect) {
    return { ...rect, cx: Math.round(rect.x + rect.width / 2), cy: Math.round(rect.y + rect.height / 2) };
}

function iconName(button) {
    if (button._isFolder) return `folder:${button._folderData?.id}`;
    if (button._isGridBtn) return 'app-grid';
    if (button._isMusicPill) return 'music-pill';
    if (button._isOverflowBtn) return 'overflow';
    return button._delegate?.app?.get_id?.() ?? button._modType ?? null;
}

function readIcons(dockUI) {
    const icons = [];
    for (const button of dockUI.boxActor.get_children()) {
        const id = iconName(button);
        if (!id || !button.visible) continue;
        icons.push({ id, opacity: button.opacity, ...withMiddle(roundedRect(button)) });
    }
    return icons;
}

/** The icons that have left the dock and still fade out over it. */
function readLeavingIcons() {
    return Main.uiGroup.get_children()
        .filter(child => child._delegate?.button === child && isSeen(child))
        .map(button => ({ id: iconName(button), opacity: button.opacity }));
}

function readWindows() {
    const windows = [];
    for (const actor of global.get_window_actors()) {
        const window = actor.meta_window;
        if (window?.get_window_type() !== Meta.WindowType.NORMAL) continue;
        const { x, y, width, height } = window.get_frame_rect();
        windows.push({
            title: window.get_title(),
            isMinimized: window.minimized,
            isMaximized: window.is_maximized(),
            isFullscreen: window.is_fullscreen(),
            isFocused: window.has_focus(),
            isShown: actor.visible,
            opacity: actor.opacity,
            // GNOME's own animations change this one, the dock's do not.
            scale: actor.scale_x,
            effects: actor.get_effects().length,
            // How far the dock's effects have taken it towards the dock, from 0 to 1.
            progress: actor.get_effects().map(effect => effect.progress).filter(value => typeof value === 'number'),
            x, y, width, height,
        });
    }
    return windows;
}

/** The apps in the dock folder that is open, in the order they are shown. */
function readFolderIcons(dockUI) {
    const grid = dockUI.activeFolderMenu?.gridMasterBox;
    if (!isSeen(grid)) return [];
    return grid.get_children()
        .flatMap(row => row.get_children())
        .filter(button => button._appId)
        .map(button => ({
            id: button._appId,
            opacity: button.opacity,
            isLit: /background-color: rgba/.test(button.get_style() ?? ''),
            dots: countDots(button),
            ...withMiddle(roundedRect(button)),
        }));
}

/** How many windows the dots under an icon in a folder stand for. */
function countDots(button) {
    const dots = button.child?.get_children().find(child => child._isIndicator);
    return dots ? Math.max(1, dots.get_n_children()) : 0;
}

/** The sliders for the look of the open folder, its plate and then its letter, with their values from 0 to 1. */
function readFolderSliders(dockUI) {
    const sections = dockUI.activeFolderMenu?.builder?._sections ?? [];
    const find = actor => (typeof actor.value === 'number' ? [actor] : actor.get_children().flatMap(find));
    return sections.filter(isInPlace).flatMap(find)
        .map(slider => ({ value: Math.round(slider.value * 100) / 100, place: shownRect(slider) }));
}

function isInPlace(actor) {
    try {
        return actor.get_parent() !== null;
    } catch {
        return false;
    }
}

/** How many copies of an icon are on the screen that a drag carries, or that fly back after it. */
function countDragCopies() {
    return Main.uiGroup.get_children().filter(child => child instanceof Clutter.Clone && isSeen(child)).length;
}

/** The window the large preview shows, and how clearly. */
function readPeek(peekManager) {
    // While it fades in it is see-through, but it is there.
    if (!peekManager?.bigPreviewContainer?.mapped) return null;
    const title = peekManager._shownTarget?.get_title?.();
    return title ? { title, opacity: peekManager.bigPreviewContainer.opacity } : null;
}

function readPanelItems() {
    const items = {};
    for (const [name, item] of Object.entries(Main.panel.statusArea)) items[name] = isSeen(item);
    return items;
}

/** Where everything stands that shares the panel with the dock's own icons. */
function readPanelParts(dockUI) {
    const parts = Object.entries(Main.panel.statusArea).filter(([, item]) => dockUI.actor.contains(item));
    parts.push(['workspaces', dockUI.panelIntegrator?._workspaceIndicator]);
    parts.push(['tray arrow', dockUI.panelIntegrator?.extensionApplets?._arrowButton]);
    return parts.filter(([, item]) => isSeen(item)).map(([name, item]) => ({ name, ...withMiddle(roundedRect(item)) }));
}

/** The names of what is in GNOME's own top bar, from left to right, shown or not. */
function readTopBar() {
    const names = new Map(Object.entries(Main.panel.statusArea).map(([name, item]) => [item.container, name]));
    return [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]
        .map(box => box.get_children().map(child => names.get(child) ?? '?').join(' '));
}

/** What the start menu shows, who gets the keys, and how far a list in it is scrolled. */
function readStartMenu(startMenu) {
    if (!startMenu?.isOpen) return null;
    const focus = global.stage.key_focus;
    const scrolled = view => Math.round(view?.vadjustment?.value ?? 0);
    return {
        view: startMenu._activeView,
        text: startMenu._entry.text,
        isTyping: startMenu._entry.contains(focus),
        focus: isAlive(focus) ? shownRect(focus) : null,
        menu: shownRect(startMenu._box),
        folder: shownRect(startMenu._folderBox),
        resultsScroll: scrolled(startMenu._views.search?.actor),
        folderScroll: scrolled(startMenu._folderScroll),
    };
}

/** The monitor each dock is on, where its background is there, and whether it hides. */
export function readDocks(docks) {
    return docks.map(dockUI => ({
        monitor: dockUI.monitorManager.getCurrentMonitor().index,
        background: shownRect(dockUI.bgActor),
        isHidden: Boolean(dockUI.autoHideManager?.isHidden),
    }));
}

export function readState(dockUI, dockState) {
    const { actor, autoHideManager: autoHide } = dockUI;
    const { appManager } = dockUI;
    const monitor = Main.layoutManager.primaryMonitor;
    const workArea = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
    const startMenu = dockUI.startMenu;
    return {
        dock: {
            ...roundedRect(actor),
            opacity: actor.opacity,
            isHidden: Boolean(autoHide?.isHidden),
            isAnimating: Boolean(autoHide?.isAnimating),
            isDragging: Boolean(dockState(actor).isDragging),
            offset: [Math.round(actor.translation_x), Math.round(actor.translation_y)],
        },
        background: shownRect(dockUI.bgActor),
        blur: readBlur(dockUI.dockBlur),
        workArea: { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height },
        icons: readIcons(dockUI),
        leavingIcons: readLeavingIcons(),
        favorites: appManager.favManager.getFavorites().map(app => app.get_id()),
        // GNOME's own list, which also has the apps that are not installed now.
        savedFavorites: global.settings.get_strv('favorite-apps'),
        folders: appManager.getFolders().map(({ id, name, apps }) => ({ id, name, apps: [...apps] })),
        open: {
            folder: shownRect(dockUI.activeFolderMenu?.menuContainer),
            context: shownRect(dockUI.activeContextMenu?.menuContainer),
            tray: shownRect(dockUI.activeTrayMenu?.menuContainer),
            overflow: dockUI.overflowMenu?.isOpen ? shownRect(dockUI.overflowMenu._container) : null,
            start: startMenu?.isOpen ? shownRect(startMenu._box) : null,
        },
        startMenu: readStartMenu(startMenu),
        folderIcons: readFolderIcons(dockUI),
        folderSliders: readFolderSliders(dockUI),
        folderScroll: Math.round(dockUI.activeFolderMenu?.gridScroll?.vadjustment?.value ?? 0),
        cover: dockUI.boxActor.get_children().find(button => button._isMusicPill)?._lastArtUrl ?? null,
        dragCopies: countDragCopies(),
        peek: readPeek(dockState(actor).peekManager),
        panelItems: readPanelItems(),
        panelParts: readPanelParts(dockUI),
        workspaceDots: dockUI.panelIntegrator?._workspaceIndicator?.get_n_children() ?? 0,
        topBar: readTopBar(),
        trayArrow: shownRect(dockUI.panelIntegrator?.extensionApplets?._arrowButton),
        banner: shownRect(Main.messageTray._bannerBin),
        windows: readWindows(),
        isOverviewOpen: Main.overview.visible,
    };
}

function* walk(actor) {
    if (!actor.visible || actor.opacity === 0) return;
    yield actor;
    for (const child of actor.get_children()) yield* walk(child);
}

/**
 * The parts of the screen whose text, or name for screen readers, has the words in it, topmost
 * last. This finds a menu entry or a button without knowing how the menu is built. The full name
 * of an icon, such as "window-close-symbolic", finds the places that show it.
 */
export function findText(words) {
    const wanted = words.toLowerCase();
    const found = [];
    for (const actor of walk(global.stage)) {
        if (!isSeen(actor)) continue;
        if (actor instanceof St.Icon && actor.icon_name === words) {
            found.push({ text: words, type: 'Icon', ...withMiddle(roundedRect(actor)) });
            continue;
        }
        const isLabel = actor instanceof St.Label || actor instanceof St.Entry;
        // A button that was given its text as a label has no St.Label in it.
        const name = actor.accessible_name || (actor instanceof St.Button ? actor.label : '');
        const text = (isLabel ? actor.text : name) || '';
        if (!text.toLowerCase().includes(wanted)) continue;
        found.push({ text, type: actor.constructor.name, ...withMiddle(roundedRect(actor)) });
    }
    return found.slice(-MAX_FOUND);
}
