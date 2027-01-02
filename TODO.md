# Tare Dock to-do

Working list for branch `dev/v1.6.0`, updated on 2027-01-02. Upstream is [NarkAgni/dhruva](https://github.com/NarkAgni/dhruva), checked at `c4b7b41` (v5.4.1). "PR #n" and short hashes refer to upstream.

Each item says how sure we are:

- **reproduced**: seen failing in the isolated headless shell (GNOME 51)
- **by reading**: the code path is the same here, but the fault was not seen
- **not checked**: nobody has looked yet

Tick an item when it is done and delete it once it is released.

Only GNOME 51 is supported. Line counts are estimates from reading.

## Before the release

- [ ] Try the app drop in a live session: drag an app from the app grid onto the dock with hover zoom on and off, and cancel one drag. Only measured headless so far (`18005b4`).
- [ ] Try the v1.5.0 drag fixes in a live session: drag an icon and press Escape, on the dock and in a folder; drag one quickly; change the favourites in GNOME's overview.
- [ ] Try the v1.5.0 hiding and window fixes in a live session: drag a window over the dock; open and close a folder on the hidden dock; play a fullscreen video, switch to a maximized window and back; restore a window while it is still being minimized.
- [ ] Try the v1.5.0 panel and tray fixes in a live session: a second keyboard layout; another extension whose text changes, such as a system meter; "Show on panel" with the tray open; right and middle click on a real tray app.
- [ ] Try the v1.3.0 ports in a live session: hot corner in Panel Mode (`0532d47`), open animation with the effect set to None (`8f0b9ed`), first preview fade (`ce04378`).
- [ ] Try the v1.6.0 folder fixes in a live session: a folder on a second monitor, a large one scrolled, apps dragged in from the dock and out to a place on it. Touch was not tried.
- [ ] Try the v1.6.0 panel fixes in a live session: a real tray app that sends a picture, the icon size changed in Panel Mode, a tray menu left open while another app starts.
- [ ] Look at the question before the Trash is emptied: its last line must not end in "…". Only changed by reading, as the headless session shares the real Trash.
- [x] `metadata.json` lists GNOME 51 only; 45 to 50 are no longer supported, and the code that was only there for them is gone.
- [ ] Release v1.6.0 through gh-release-flow (`open-pr`, then merge).

## Bugs

A name in `code` after "reproduced" is the scenario in `tools/measure.sh` that shows the fault.

### Start menu and music

The start menu files are in `src/ui/startmenu/`.

- [x] **Calculator gives wrong results** (reproduced with its code run on its own). A single comma before three digits is read the way the language writes numbers; `%` is a percentage unless a number follows.
- [x] **Search results keep the old scroll position** (reproduced: `start-menu-use`).
- [x] **Letters typed after the arrow keys are lost** (reproduced: `start-menu-use`).
- [x] **Apps cannot be dragged out of a start menu folder** (reproduced: `start-menu-use`): only the folder itself took a drop.
- [x] **A large start menu folder does not scroll** and pushes the menu off the screen (reproduced: `start-menu-use`).
- [x] **Wrong cover after a quick song change** (reproduced: `cover-switch`).
- [x] An app can end up pinned twice: pin one that is in a folder, then take it out of the folder (reproduced: `start-menu-use`).
- [x] The "Continue" card keeps an old time or picture when a file was saved again (reproduced: `start-recent`).
- [x] An open folder stands 9 px right of the middle (reproduced: `start-menu-use`).
- [x] Left and Right move the text cursor and not the selection while a folder is open (reproduced: `start-menu-use`).

### Dock folders

In `src/ui/folder-menu/` where no other place is named.

- [x] The hover highlight stays off after an app was moved in the folder (reproduced: `folder-use`).
- [x] A folder closes as soon as another app on the dock is pressed, so that app cannot be dragged into it and is started instead (reproduced: `folder-use`).
- [x] An app dragged out of a folder lands next to the folder and not where it was dropped (reproduced: `folder-use`).
- [x] A large folder can cover the top bar (reproduced: `folder-large`). It scrolls now.
- [x] With several monitors a folder can spill onto the next one (by reading; its place is worked out in `FolderPlacement.js` now, which has tests).
- [x] "Reset style" resets the colour and the sliders but goes on showing the old ones (reproduced: `folder-style`).
- [x] The running dots in an open folder do not follow apps that start or quit (reproduced: `folder-use`).
- [x] A change to a folder redraws the dock without its animation (reproduced: `folder-drag`).
- [x] A slider moved right before the folder closes is not saved (reproduced: `folder-style`, with GNOME's animations off).
- [x] An icon dropped into a folder shows on the dock for a moment before it goes (reproduced: `folder-use`).

### Panel and tray

- [x] The tray arrow, the clock, the quick settings, the workspace dots and the icons of other extensions keep their old size after the icon size is changed (reproduced: `tray-changes`).
- [x] "Tidy Up Tray" in the settings does nothing until something else changes in the tray (reproduced: `tray-changes`).
- [x] The open menu of an icon in the tray closes when another icon comes to the tray or leaves it (reproduced: `tray-changes`).
- [x] An icon that is dragged along the panel falls back when the panel changes meanwhile (reproduced: `applet-drag`).
- [x] Tray icons that are only a picture stay in the hidden top bar (`53e1471`, PR #195, reproduced: `tray-changes`).
- [x] Warnings in the log when an icon goes back next to one that went away (`3eaf014`, reproduced: `applet-drag`).
- [x] Escape does not close the tray (`c6b0077`, reproduced: `tray-changes`).
- [x] Notification banners are taken back from an extension that moved them (`0d60c4c`, reproduced: `banners`).

### Dock

- [x] **The order of icons and folders is lost at start-up** (`b6a7f9f`, #188, reproduced: `order-kept`).
- [x] Room is made for an app among the modules of the dock, where it cannot land (reproduced: `drop-modules`).
- [x] Icons on their way out are destroyed twice when the dock goes (reproduced: `favorites-outside`).
- [x] **Launches from a second dock** play GNOME's animation as well (`c5cca7c`, PR #134, reproduced: `second-dock`).
- [x] **Blur stays wide after the dock shrinks** (PR #146): not taken. It does not happen here; `blur-follows` stays as a check.
- [x] **Close animation lost for windows focused or restored from the dock** (`d1c8500`): not taken. The mark that blocked it is dropped after a second here (by reading).
- [x] **Empty Trash** (`abe2881`, issue #200): the menu entry was already here; the cut-off question is changed by reading.
- [x] **Lyrics of an unrelated song** for a film or a series (issue #199).
- [ ] The dock blinks when another extension is switched off, as GNOME then restarts the extensions that came after it (`d3d2811`, by reading, `DockUI.show()`). About 40 lines for the plain case, which would read the state of other extensions; upstream's version also animates the panel and is much larger.
- [ ] **Hot corner stays dead in Panel Mode when Tare Topbar is on** (reproduced, 3 runs). Tare Topbar sizes the corner from the top bar's height, which is 0 in Panel Mode, and overrides the dock's fix each time it shows or hides the bar. The fix belongs in Tare Topbar's hiding code (`src/hide/panelVisibilityManager.js`, `_updateHotCorner`); not sized.
- [ ] The dock cannot be called up over a window that shows no pointer after the last mouse was away, until the pointer has been somewhere else (seen headless in Panel Mode with a maximized window). `_syncPointerCapture` takes it for a game that hides the pointer. Not checked with a real mouse.
- [ ] **One missed hot corner push after switching Panel Mode off with Tare Topbar on** (seen once in 3 runs, 0 in 3 before the port). Cause unknown.

## Polish left over from upstream commits

- [ ] `b918a4c` smoother animations: a few tooltip and zoom lines. The icon and background parts are in.
- [ ] `dc36473` genie shape change: 1 file, about 22 lines, visual only.
- [ ] `9a01e91` start menu open and close animations: about 190 lines over 7 files. The search fixes are in.
- [ ] `2642757` music pill: popup polish and the pill animating with the dock. 7 files, about 130 lines, in code reworked here.
- [ ] `c6b0077` a long tray scrolls: about 25 lines. Needed only with more icons than fit on the screen.
- [ ] `34f7c90` new background options for the blur: prefs plus one settings key. The overview blur itself is fixed here in another way.

## Features

- [x] **Spread down to zero** (PR #182): only the hovered icon zooms.
- [x] **Middle click closes an app's windows** (PR #184): off at first (`middle-click`).
- [ ] **Focused app's dots stretch into pills** (PR #175): take only the indicator part; the PR also bundles PR #176's fix, shorter tooltip delays and a custom desktop icon.
- [ ] **Live calendar icon** (PR #123 or PR #77, two competing versions): 10 files +160, or 7 files +384; one new key each.
- [ ] **Rounded tooltip pointer** (`8721281`): 3 files, about 56 lines.
- [ ] **New dock, scroll, start menu and touch options** (`4f5f768`): 30 files, about 414 lines, 8 new settings keys. Not broken down yet; some may already exist here (fullscreen reveal does).
- [ ] **Size and gap of inline tray icons** (PR #191): 4 files, about 90 lines, two new settings keys. Its defaults would change the look for those who use inline icons now.
- [ ] **PaperWM monitor handling** (PR #162): 7 files, +168. Its unpinned-app half is already here.
- [ ] **Panel Mode next to Tare Topbar.** Running both breaks nothing, but Panel Mode switches off what Tare Topbar is for. Make Tare Topbar stand down in Panel Mode

## Decisions to make

- [ ] **Upstream's new looks since v5.3.13.** None is a fix, and each changes what people see now:
  - `8421f35` window card and page dots in the previews: 7 files, +294 −151, one new setting.
  - `d93056b` context menu with its actions as an icon bar: 6 files, +477 −353. `a605d22` does the same for folders: 3 files, +95 −129.
  - `7e641a4` the menu for apps that do not fit, split into running and pinned: 4 files, +74 −24. The smallest one.
  - `734fa96` (also PR #196) icons dragged between the tray and the panel: 9 files, +438 −473, in code reworked here.
  - `16470c7` progress ring around the cover and lyrics that fill as they are sung: 5 files, +141 −114, in code reworked here.
- [ ] **Shorter delays**: previews and tooltips after 250 ms and not 600, fading in 100 ms and not 220 (PR #187, 1 file, 2 lines); the context menu after 40 ms and not 150 (PR #186, 1 line).
- [ ] **Music pill hover.** Today it only shows the skip buttons. Options: left click opens the player (a setting or the new default); a tooltip; the player popup on hover.

## Architecture

Large pieces, for after the release. Reusing icons touches the render core and is on the same scale as the other two.

- [ ] **One frame clock per dock.** Per-frame work is driven from several places today: `src/core/FrameTicker.js` and `src/core/StageFrameWatcher.js`, used by the magnifier engine, tooltip renderer, drag loop, context menu, folder menu and music pill.
- [ ] **One animation system for icons.** Icon motion is spread over direct `ease()` calls (147 calls in 34 files across the whole extension), the magnifier's own per-frame engine, and the layout settle code.
- [ ] **Reuse unchanged icons on a redraw.** A dock whose icons changed rebuilds every icon: 113 renders, median 10.5 ms, over 21 scenarios. A further 54 of 167 renders rebuilt icons with nothing changed, 45 of them the two at shell start; the rest came from a music player starting or stopping and from settings changes. The Trash and folder click case is fixed (`b887532`), and so are the two at shell start and the ones for the Music Pill, except while the pointer is on the dock. Of the 56 settings that rebuilt the dock, the 16 that no icon is built from no longer do; the other 40 change how icons are built.

## Upstream watch

- [ ] Own PRs #173 (zoomed icons at 2x) and #174 (music volume scroll): still open, but the maintainer has written their own version of both, so they can be closed.
- [ ] Re-check upstream for commits after `c4b7b41`. Its history has been rewritten twice, so compare by subject, not by hash.
- [x] Checked and not needed here: PR #141 (no icon stays zoomed, see `zoom-leave`), #146 (see `blur-follows`), and the fix for clicks on X11 (`447a081`, #190). Already here: #127, #128, #129, #130, #138, #157, #176, #183, #185, #192, #197 in part.
- [ ] Issue #180 (use Blur My Shell's settings for the dock blur): open, no maintainer reply.
