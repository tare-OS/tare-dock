# Tare Dock to-do

Working list for branch `dev/v1.5.0`, updated on 2026-12-30. Upstream is [NarkAgni/dhruva](https://github.com/NarkAgni/dhruva), checked at `6eed1f6` (v5.3.13). "PR #n" and short hashes refer to upstream.

Each item says how sure we are:

- **reproduced**: seen failing in the isolated headless shell (GNOME 51)
- **by reading**: the code path is the same here, but the fault was not seen
- **not checked**: nobody has looked yet

Tick an item when it is done and delete it once it is released.

Groups 1 to 3 below are done. Group 4 is next; what comes after it has no order yet. Line counts are estimates from reading.

## Before the release

- [ ] Try the app drop in a live session: drag an app from the app grid onto the dock with hover zoom on and off, and cancel one drag. Only measured headless so far (`18005b4`).
- [ ] Try the v1.5.0 drag fixes in a live session: drag an icon and press Escape, on the dock and in a folder; drag one quickly; change the favourites in GNOME's overview.
- [ ] Try the v1.5.0 hiding and window fixes in a live session: drag a window over the dock; open and close a folder on the hidden dock; play a fullscreen video, switch to a maximized window and back; restore a window while it is still being minimized.
- [ ] Try the v1.5.0 panel and tray fixes in a live session: a second keyboard layout; another extension whose text changes, such as a system meter; "Show on panel" with the tray open; right and middle click on a real tray app.
- [ ] Try the v1.3.0 ports in a live session: hot corner in Panel Mode (`0532d47`), open animation with the effect set to None (`8f0b9ed`), first preview fade (`ce04378`).
- [ ] Decide how far to test GNOME older than 51: `metadata.json` lists 45 to 51, and every v1.5.0 fix was only run on 51. Touch was not tried either.
- [ ] Release v1.5.0 through gh-release-flow (`open-pr`, then merge). Bug fixes only.

## Bugs, in the order they are being fixed

A name in `code` after "reproduced" is the scenario in `tools/measure.sh` that shows the fault.

### 1. Dragging and lost apps

- [x] **Escape during a drag removes or moves the app**, on the dock and in folders, and letting go of the button starts one (`f863f73`, reproduced: `drag-cancel`, `folder-cancel`).
- [x] **A fast drag lands early** (`f863f73`, reproduced: `drag-fast`).
- [x] **Moving an icon drops or misplaces apps that are not installed at that moment**: GNOME's favourites, dock folders, the start menu's pins and folders, the panel's and the tray's icons (reproduced: `missing-apps`, `folder-drag`, `start-order`, `applet-order`).
- [x] **Dock ignores favourites changed outside it** (PR #183, reproduced: `favorites-outside`). Pinned apps now follow the order of GNOME's favourites; folders keep their place.

### 2. Hiding, fullscreen and windows

- [x] **Dock does not hide while a window is dragged over it** (reproduced: `dodge-drag`).
- [x] **Dock stays out after a menu closes** (reproduced: `menu-closed`, `panel-menu-closed`): app menus, folders, the tray and the menu for apps that do not fit.
- [x] **Fullscreen handling** (PR #185, reproduced: `fullscreen-behind`). A maximized window in front of a fullscreen one counts as fullscreen no longer.
- [x] **Maximized windows slip behind an always-visible dock after fullscreen** (PR #176, reproduced: `fullscreen-behind`, `fullscreen-space`).
- [x] **Leftovers of the minimize effect and the previews** (`90dc4a8`, reproduced: `effect-overlap`, `fade-overlap`, `preview-gone`).
- [x] **Zoom stays stuck after the pointer leaves** (PR #141): not taken. No icon stayed zoomed in 15 ways of leaving, each in 9 set-ups; `zoom-leave` stays as a check.
- [x] **Overview stays open when the dock is enabled just after start-up** (reproduced: `late-dock`).
- [x] **Window effects other than magic lamp on GNOME 51**: snake, vortex, crt, origami and jelly pass `effect-overlap` and look right in its pictures.

### 3. Panel and tray

- [x] **Keyboard layout icon missing in Panel Mode** (PR #192, reproduced: `panel-keyboard`).
- [x] **Text of another extension's icon is cut** when it gets longer (reproduced: `panel-space`). On a panel at the side a text wider than the panel ends in "…" and no longer hangs over its edge.
- [x] **"Show on panel" closes the tray**, and a menu another extension opened closes by itself (reproduced: `tray-stays`).
- [x] **Icons on the left get no space** (reproduced: `panel-space`).
- [x] **Workspace dots** (reproduced: `panel-space`): added dots stood over the first app.
- [x] **Tray clicks** (reproduced: `tray-clicks`): the click after a cancelled drag was lost, and right and middle click did nothing.
- [x] **Warning in the log after an icon is moved in the tray** (reproduced: `applet-order`, `gjs_criticals`).

### 4. Start menu and music

The start menu files are in `src/ui/startmenu/`.

- [ ] **Calculator gives wrong results** (reproduced with its code run on its own): `1,000+1` gives 2, `50%+1` gives 0, `2026-12-30` gives 1984. In `Calculator.js` a comma always means a decimal point and `%` always a remainder. About 25 lines. Upstream (`5020684`) reads `1,250*2` as 2500, which is wrong where the comma is the decimal sign, so do not copy that part as is.
- [ ] **Search results keep the old scroll position** (by reading, `SearchView.js:74`). About 3 lines.
- [ ] **Letters typed after the arrow keys are lost** (by reading, `StartMenu.js:232`). About 20 lines.
- [ ] **Apps cannot be dragged out of a start menu folder** (by reading, `StartMenu.js:466`): only the folder itself takes a drop. "Remove from Folder" in the menu works. About 12 lines.
- [ ] **A large start menu folder does not scroll** and pushes the menu off the screen (by reading, `StartMenu.js:467`). About 15 lines.
- [ ] **Wrong cover after a quick song change** (reproduced: `cover-switch`, which does not fail on every run). By reading, `MusicPill.js:1066` goes back to the first song without calling off the cover still on its way.

### Not in one of these yet

Start menu:

- [ ] An app can end up pinned twice: pin one that is in a folder, then take it out of the folder (by reading, `StartMenuData.removeFromFolder`). About 2 lines.
- [ ] The "Continue" card keeps an old time or picture when a file was saved again (by reading, `HomeView.js:384`). 2 lines.
- [ ] An open folder stands 9 px right of the middle (by reading, `StartMenu.js:932`). 1 line.
- [ ] Left and Right may move the text cursor and not the selection while a folder is open (not checked).

Dock folders, in `src/ui/folder-menu/` where no other place is named:

- [ ] The hover highlight stays off after an app was moved in the folder (by reading, `_isInternalDragging`). 1 line in `refreshGrid`.
- [ ] A folder closes as soon as another app on the dock is pressed, so that app cannot be dragged into it (by reading, `DockUI.js:352`). About 15 lines; a plain click still has to close the folder.
- [ ] An app dragged out of a folder lands next to the folder and not where it was dropped (by reading, `ExternalDrop.js:407`). About 25 lines.
- [ ] A large folder can cover the top bar (by reading, `FolderMenu.js:277`). About 35 lines, as it has to scroll.
- [ ] With several monitors a folder can spill onto the next one (by reading, `FolderMenu.js:276`). About 6 lines.
- [ ] "Reset style" resets the colour and the sliders but goes on showing the old ones (by reading, `_resetStyle`). About 15 lines.
- [ ] The running dots in an open folder do not follow apps that start or quit (by reading, `FolderMenu.js:209`). About 10 lines.
- [ ] A change to a folder redraws the dock without its animation (by reading, `FolderManager.js:140`). 3 lines.
- [ ] A slider moved right before the folder closes is not saved (by reading, `_saveSoonId`). About 4 lines.
- [ ] An icon dropped into a folder may show for a moment before it goes (not checked, `DragDrop.js:418`).

Panel and tray:

- [ ] The tray arrow keeps its old size after the icon size is changed, and the icons of other extensions keep theirs until the panel is next set up again (reproduced).
- [ ] "Tidy Up Tray" in the settings does nothing until the panel is next set up again (by reading, `DockUI.js` watches only `tray-inline`). About 5 lines.
- [ ] The open menu of an icon in the tray closes when another icon comes to the tray or leaves it (by reading, `TrayMenu.js`).
- [ ] Dragging an icon along the panel goes wrong when the panel changes meanwhile (by reading, `PanelIntegrator.js:275`). About 12 lines.

Dock:

- [ ] An app can be dropped among the modules of the dock (by reading, `isSlotButton`).
- [ ] The dock blinks when another extension is switched off, as GNOME then restarts the extensions that came after it (`d3d2811`, by reading, `DockUI.js:826`). About 40 lines, which would read the state of other extensions.
- [ ] Icons on their way out are destroyed twice when the dock goes (by reading, `DockTransitions.js:397`). Only a warning in the log; 2 lines.
- [ ] **Hot corner stays dead in Panel Mode when Tare Topbar is on** (reproduced, 3 runs). Tare Topbar sizes the corner from the top bar's height, which is 0 in Panel Mode, and overrides the dock's fix each time it shows or hides the bar. The fix belongs in Tare Topbar's hiding code (`src/hide/panelVisibilityManager.js`, `_updateHotCorner`); not sized.
- [ ] **Blur stays wide after the dock shrinks** (PR #146, by reading). Blur matched the background when apps opened; the shrink case was not run. 4 files, +178.
- [ ] **Launches from a second dock** (PR #134, by reading). Three lines that match a pending launch to the dock on the window's own monitor are missing; the rest of the PR is here.
- [ ] **Close animation lost for windows focused or restored from the dock** (rest of `d1c8500`, not checked). About 17 lines in `src/ui/effects/WindowEffects.js`.
- [ ] **Empty Trash dialog** (`abe2881`, not checked). 2 lines in the trash dialog. The headless session sees the real Trash, so this needs a throwaway account or a live check.
- [ ] The dock cannot be called up over a window that shows no pointer after the last mouse was away, until the pointer has been somewhere else (seen headless in Panel Mode with a maximized window). `_syncPointerCapture` takes it for a game that hides the pointer. Not checked with a real mouse.
- [ ] **One missed hot corner push after switching Panel Mode off with Tare Topbar on** (seen once in 3 runs, 0 in 3 before the port). Cause unknown.

## Polish left over from upstream commits

- [ ] `b918a4c` smoother animations: a few tooltip and zoom lines. The icon and background parts are in.
- [ ] `dc36473` genie shape change: 1 file, about 22 lines, visual only.
- [ ] `9a01e91` start menu open and close animations: about 190 lines over 7 files. The search fixes are in.
- [ ] `2642757` music pill: popup polish and the pill animating with the dock. 7 files, about 130 lines, in code reworked here.
- [ ] `0d60c4c` let other extensions move notification banners in Panel Mode: 1 file, 6 lines.
- [ ] `c6b0077` tray: Escape closes it (about 3 lines) and a long one scrolls (about 25). The rest of its rework is not needed for either.
- [ ] `34f7c90` new background options for the blur: prefs plus one settings key. The overview blur itself is fixed here in another way.

## Features

- [ ] **Spread down to zero** (PR #182): only the hovered icon zooms. Today the slider stops at 2 and a stored 0 falls back to 3.5. 4 files, +64 −7.
- [ ] **Middle click closes an app's windows** (PR #184): 4 files, +12, one new settings key.
- [ ] **Focused app's dots stretch into pills** (PR #175): take only the indicator part; the PR also bundles PR #176's fix, shorter tooltip delays and a custom desktop icon.
- [ ] **Live calendar icon** (PR #123 or PR #77, two competing versions): 10 files +160, or 7 files +384; one new key each.
- [ ] **Rounded tooltip pointer** (`8721281`): 3 files, about 56 lines.
- [ ] **New dock, scroll, start menu and touch options** (`4f5f768`): 30 files, about 414 lines, 8 new settings keys. Not broken down yet; some may already exist here (fullscreen reveal does).
- [ ] **Size and gap of inline tray icons** (PR #191): 4 files, about 90 lines, two new settings keys. Its defaults would change the look for those who use inline icons now.
- [ ] **PaperWM monitor handling** (PR #162): 7 files, +168. Its unpinned-app half is already here.
- [ ] **Display scale on GNOME older than 51** (`cc25548`, `2e8c424`): 30 files. Not needed on 51 (measured at scale 2); `metadata.json` lists 45 to 51 and only 51 is tested.
- [ ] **Window blur behind the dock on GNOME 50** (PR #133): 1 file, +106. Not tested here.

## Decisions to make

- [ ] **Panel Mode next to Tare Topbar.** Running both breaks nothing, but Panel Mode switches off what Tare Topbar is for. Options: leave as is; hide Panel Mode in tare-OS; make Tare Topbar stand down in Panel Mode; remove Panel Mode.
- [ ] **Music pill hover.** Today it only shows the skip buttons. Options: left click opens the player (a setting or the new default); a tooltip; the player popup on hover.

## Architecture

Large pieces, for after the release. Reusing icons touches the render core and is on the same scale as the other two.

- [ ] **One frame clock per dock.** Per-frame work is driven from several places today: `src/core/FrameTicker.js` and `src/core/StageFrameWatcher.js`, used by the magnifier engine, tooltip renderer, drag loop, context menu, folder menu and music pill.
- [ ] **One animation system for icons.** Icon motion is spread over direct `ease()` calls (147 calls in 34 files across the whole extension), the magnifier's own per-frame engine, and the layout settle code.
- [ ] **Reuse unchanged icons on a redraw.** A dock whose icons changed rebuilds every icon: 113 renders, median 10.5 ms, over 21 scenarios. A further 54 of 167 renders rebuilt icons with nothing changed, 45 of them the two at shell start; the rest came from a music player starting or stopping and from settings changes. The Trash and folder click case is fixed (`b887532`), and so are the two at shell start and the ones for the Music Pill, except while the pointer is on the dock. Of the 56 settings that rebuilt the dock, the 16 that no icon is built from no longer do; the other 40 change how icons are built.

## Upstream watch

- [ ] Own PRs #173 (zoomed icons at 2x) and #174 (music volume scroll): open, merge cleanly, no review. The maintainer has merged no outside PR since 21 November and closed two on 28 December after writing their own fix.
- [ ] Re-check upstream for commits after `6eed1f6`. Its history has been rewritten twice, so compare by subject, not by hash.
- [ ] Issue #180 (use Blur My Shell's settings for the dock blur): open, no maintainer reply.
