# Tare Dock to-do

Working list for branch `dev/v1.3.0`, written on 2026-12-28. Upstream is [NarkAgni/dhruva](https://github.com/NarkAgni/dhruva), checked at `c02fc8d` (v5.3.0). "PR #n" and short hashes refer to upstream.

Each item says how sure we are:

- **reproduced**: seen failing in the isolated headless shell (GNOME 51)
- **by reading**: the code path is the same here, but the fault was not seen
- **not checked**: nobody has looked yet

Tick an item when it is done and delete it once it is released.

## Before the release

- [ ] Try the app drop in a live session: drag an app from the app grid onto the dock with hover zoom on and off, and cancel one drag. Only measured headless so far (`18005b4`).
- [ ] Try today's ports in a live session: hot corner in Panel Mode (`0532d47`), open animation with the effect set to None (`8f0b9ed`), first preview fade (`ce04378`).
- [ ] Release v1.3.0 through gh-release-flow (`open-pr`, then merge).

## Bugs

### Confirmed here

- [ ] **Dock ignores favourites changed outside it** (PR #183, reproduced). Pinning or reordering from GNOME's overview, an extension or `gsettings` does not show until the dock redraws for another reason. Fix: 4 files, +99 −11, one new shell-free module with tests; only the `tests/run.js` import line conflicts. Decide first whether pinned apps should follow the favourites order, which comes with it.
- [ ] **Hot corner stays dead in Panel Mode when Tare Topbar is on** (reproduced, 3 runs). Tare Topbar sizes the corner from the top bar's height, which is 0 in Panel Mode, and overrides the dock's fix each time it shows or hides the bar. The fix belongs in Tare Topbar's hiding code (`src/hide/panelVisibilityManager.js`, `_updateHotCorner`); not sized.
- [ ] **Overview stays open when the dock is enabled just after start-up** (reproduced every time in the no-GPU VM). `closeOverviewAtLogin` in `src/core/LoginOverview.js` does nothing once GNOME's start-up has completed. Fix: when the dock is enabled just after that and the overview is still the untouched start-up one, close it; an overview the user opened must stay open. 1 file plus tests; verify in the same VM.

### Same code here, fault not seen

- [ ] **Maximized windows slip behind an always-visible dock after fullscreen** (PR #176, by reading). Not reproduced in 3 fullscreen-then-maximize rounds; tare-OS defaults to intelligent hide. 2 files, +17 −3.
- [ ] **Zoom stays stuck after the pointer leaves** (PR #141, by reading). The same guards are in `src/ui/magnifier/Magnifier.js`. 2 files, +34 −6, needs adapting to the dock state object.
- [ ] **Blur stays wide after the dock shrinks** (PR #146, by reading). Blur matched the background when apps opened; the shrink case was not run. 4 files, +178.
- [ ] **Launches from a second dock** (PR #134, by reading). Three lines that match a pending launch to the dock on the window's own monitor are missing; the rest of the PR is here.
- [ ] **Close animation lost for windows focused or restored from the dock** (rest of `d1c8500`, not checked). About 17 lines in `src/ui/effects/WindowEffects.js`.
- [ ] **Empty Trash dialog** (`abe2881`, not checked). 2 lines in the trash dialog. The headless session sees the real Trash, so this needs a throwaway account or a live check.
- [ ] **Window effects other than magic lamp on GNOME 51** (not checked): snake, vortex, crt, origami, jelly.
- [ ] **One missed hot corner push after switching Panel Mode off with Tare Topbar on** (seen once in 3 runs, 0 in 3 before the port). Cause unknown.

## Polish left over from upstream commits

- [ ] `b918a4c` smoother animations: a few tooltip and zoom lines. The icon and background parts are in.
- [ ] `dc36473` genie shape change: 1 file, about 22 lines, visual only.
- [ ] `9a01e91` start menu open and close animations: about 190 lines over 7 files. The search fixes are in.
- [ ] `2642757` music pill: popup polish and the pill animating with the dock. 7 files, about 130 lines, in code reworked here.
- [ ] `0d60c4c` let other extensions move notification banners in Panel Mode: 1 file, 6 lines.
- [ ] `34f7c90` new background options for the blur: prefs plus one settings key. The overview blur itself is fixed here in another way.

## Features

- [ ] **Spread down to zero** (PR #182): only the hovered icon zooms. Today the slider stops at 2 and a stored 0 falls back to 3.5. 4 files, +64 −7.
- [ ] **Middle click closes an app's windows** (PR #184): 4 files, +12, one new settings key.
- [ ] **Focused app's dots stretch into pills** (PR #175): take only the indicator part; the PR also bundles PR #176's fix, shorter tooltip delays and a custom desktop icon.
- [ ] **Live calendar icon** (PR #123 or PR #77, two competing versions): 10 files +160, or 7 files +384; one new key each.
- [ ] **Rounded tooltip pointer** (`8721281`): 3 files, about 56 lines.
- [ ] **New dock, scroll, start menu and touch options** (`4f5f768`): 30 files, about 414 lines, 8 new settings keys. Not broken down yet; some may already exist here (fullscreen reveal does).
- [ ] **PaperWM monitor handling** (PR #162): 7 files, +168. Its unpinned-app half is already here.
- [ ] **Display scale on GNOME older than 51** (`cc25548`, `2e8c424`): 30 files. Not needed on 51 (measured at scale 2); `metadata.json` lists 45 to 51 and only 51 is tested.
- [ ] **Window blur behind the dock on GNOME 50** (PR #133): 1 file, +106. Not tested here.

## Decisions to make

- [ ] **Panel Mode next to Tare Topbar.** Running both breaks nothing, but Panel Mode switches off what Tare Topbar is for. Options: leave as is; hide Panel Mode in tare-OS; make Tare Topbar stand down in Panel Mode; remove Panel Mode.
- [ ] **Music pill hover.** Today it only shows the skip buttons. Options: left click opens the player (a setting or the new default); a tooltip; the player popup on hover.
- [ ] **Order of pinned apps.** Whether the dock follows the favourites order (part of PR #183).

## Architecture

Large pieces, for after the release. Reusing icons touches the render core and is on the same scale as the other two.

- [ ] **One frame clock per dock.** Per-frame work is driven from several places today: `src/core/FrameTicker.js` and `src/core/StageFrameWatcher.js`, used by the magnifier engine, tooltip renderer, drag loop, context menu, folder menu and music pill.
- [ ] **One animation system for icons.** Icon motion is spread over direct `ease()` calls (147 calls in 34 files across the whole extension), the magnifier's own per-frame engine, and the layout settle code.
- [ ] **Reuse unchanged icons on a redraw.** A dock whose icons changed rebuilds every icon: 113 renders, median 10.5 ms, over 21 scenarios. A further 54 of 167 renders rebuilt icons with nothing changed, 45 of them the two at shell start; the rest came from a music player starting or stopping and from settings changes. The Trash and folder click case is fixed (`b887532`), and so are the two at shell start and the ones for the Music Pill, except while the pointer is on the dock. Of the 56 settings that rebuilt the dock, the 16 that no icon is built from no longer do; the other 40 change how icons are built.

## Upstream watch

- [ ] Own PRs #173 (zoomed icons at 2x) and #174 (music volume scroll): open, merge cleanly, no review. The maintainer has merged no outside PR since 21 November and closed two today after writing his own fix.
- [ ] Re-check upstream for commits after `c02fc8d`. Its history has been rewritten twice, so compare by subject, not by hash.
- [ ] Issue #180 (use Blur My Shell's settings for the dock blur): open, no maintainer reply.
