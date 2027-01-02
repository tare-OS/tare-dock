# Measuring what the dock costs

`measure.sh` runs one scenario at a time against the working tree and saves the
numbers, so a change can be judged by a before and an after.

```
tools/measure.sh list
tools/measure.sh run <scenario> [label]
tools/measure.sh compare <scenario> <before-label> <after-label>
tools/measure.sh replay-diff <before-label> <after-label>
```

A typical round for one fix:

```
tools/measure.sh run idle baseline     # before the change
# ...make the change...
tools/measure.sh run idle fix          # after
tools/measure.sh compare idle baseline fix
```

Results are written to `tools/results/<scenario>/<label>.json`, which git
ignores. Without a label the short commit hash is used, with `-dirty` added
when there are uncommitted changes.

## How a run works

`run` copies the working tree to a temporary folder and loads it in a headless
GNOME Shell that has its own D-Bus session, settings, home and runtime folders.
Your own session is not touched and you do not need to log out. The shell
starts with the settings a fresh install has (the defaults in
`schemas/10_tare-dock.gschema.override`), plus whatever the scenario sets.
Drives are the exception: they are kept off the dock (`show-mounts` is off),
because the headless shell sees the drives mounted on your computer and a run
would otherwise depend on what is plugged in.

The scenario is then played with injected pointer and keyboard input
(`driver.js`) and plain test windows (`window.js`). The hot corner is off, so
parking the pointer in the top-left corner does not open the overview.
A drag is a `press:left`, a `sweep` and a `release:left` in one `driver.js`
call; a press in one call and its release in the next do not make a drag.

## What the numbers are

| Group | Source | Notes |
|---|---|---|
| `process` | `/proc` of the shell | CPU time, main-thread wake-ups, memory. Depends on the machine and on what else is running. |
| `log` | the shell's output | JavaScript errors, critical warnings (such as use of a destroyed object) and window-manager "accounting" warnings during the scenario. `gjs_criticals_at_shutdown` counts the critical warnings logged after the scenario, while the test windows close and the shell shuts down; it must be 0. |
| `counters`, `timers`, `gauges` | the extension itself (`src/core/Perf.js`) | Exact counts. The same code gives the same counts on any machine. |
| `per_call` | derived | Average time of each timed section, and counts per call of that section. |

A counter written as `zoom.frame>settings.reads` is the part of
`settings.reads` that happened inside the timed section `zoom.frame`.

A shell that shuts down does not disable its extensions first. It destroys
every actor, the dock's included, so the dock's cleanup runs in an order it
never sees otherwise; `gjs_criticals_at_shutdown` is the only number that
covers it.

GNOME Shell logs a pair of its own there for each app window still open when
it exits: `shell_global_get: assertion 'the_object' failed` and a GObject
critical after it. Mutter destroys those windows after the shell's global
object is gone, and the shell's compositor plugin asks for it. The pair is left
out of `gjs_criticals_at_shutdown`; a scenario leaves such a window when it
starts an app by a click on the dock.

Prefer the counts when judging a change. Times in microseconds include the
cost of the counters themselves and vary from run to run.

## Scenarios

| Scenario | What it does | What to read |
|---|---|---|
| `idle` | nothing, for 60 seconds | `timeouts.fired`, `process / main_thread_wakeups`, `process / cpu_ms` |
| `clock` | clock at the right end of a full-width dock; 10 windows opened and closed | `gauges / clock.live`, `gauges / sources.live` |
| `pointer-away` | pointer moves far from the dock | `per_call / stage.motion avg us`, `settings.reads per stage.motion` |
| `hover` | pointer sweeps along the dock | `per_call / zoom.frame avg us`, `settings.reads per zoom.frame`, `uigroup.scans per zoom.frame`, `alive.checks per zoom.frame`, `zoom.values.written` against `zoom.values.kept` |
| `windows` | windows opened, closed, focused, minimized | `timers / model.compute / calls`, `timers / dock.render` (time of each full rebuild of the dock), `dock.renders`, `indicator.rebuilds`, `module.window.scans` |
| `minimize-none` | minimize effect off; a window minimized and restored 5 times | `wm.minimize` against `wm.minimize.completed`, `log / wm_accounting_warnings` |
| `minimize-monitor` | two monitors, a window on the second one minimized and restored | `wm.effects.wrong.monitor` must be 0: effects that flew to an icon in another monitor's dock; `wm.minimize.completed` and `wm.unminimize.completed` must be 1 |
| `dock-toggle` | a window raised, then minimized and restored, through its dock icon (Super+1) | `wm.animations.blocked`: 2 is right, one for the minimize and one for the restore; `quicklaunch.keys` must be 3 or the hotkey did not act |
| `quick-launch` | Super+1 pressed 6 times with the shell's own Super+1 shortcut left on | `quicklaunch.keys` must be 6; `log / keybinding_clashes` counts Mutter's "Overwriting existing binding" warnings for the whole session, startup included |
| `module-launch` | the Trash opened through its dock icon (Super+1), with a stand-in file manager | `timers / launch.call`: how long the click holds up the shell; the run fails if the Trash was never opened, or if the dock's icons were rebuilt after the click: the stand-in opens no window, so `dock.renders` must be 0 |
| `panel-hover` | top-bar items on a dock that is not full width; the icons are hovered and left 6 times, and after each leave 6 layout requests arrive while the background is still settling | `bg.settle.eases` should be one per leave (`zoom.resets`), not one per layout request; `log / js_errors` must be 0 |
| `preview-close` | an icon hovered until its preview shows, then left, 5 times | `tooltip.fade.starts` must equal `tooltip.populated` (5): one fade-out per preview, however often the close is asked for; `log / js_errors` must be 0 |
| `preview-rest` | an icon hovered until its preview shows, then nothing for 15 seconds | the wake-ups printed for those 15 seconds: a few dozen is right, and about 900 means something runs on every frame while the preview is up; `log / js_errors` must be 0 |
| `preview-toggle` | a preview shown, hover zoom and previews switched off, previews switched back on, two icons hovered | `log / js_errors` must be 0; `tooltip.populated` must be 3, one preview before the switches and two after; `gauges / tooltip.blurs` peak must stay 1 |
| `peek` | an open window's icon hovered, then its thumbnail until the window shows full size, then left, 3 times | `gauges / peek.clones`: peak must be 1, so the previews were really shown, and current must be 0; `log / js_errors` must be 0 |
| `window-move` | 12 windows open, one of them moved with the keyboard across the dock and back | `per_call / autohide.window.scans per autohide.check` (at most 3: menus, covering windows, visible windows), `per_call / autohide.check avg us` |
| `notifications` | a stand-in app (`notifier.js`) sends 26 unread counts and notifications, for apps on and off the dock | `dock.renders` must be 0, a badge needs no rebuild; `badge.updates` counts the badges redrawn; `log / js_errors` must be 0 |
| `fullscreen-bypass` | two monitors; a fullscreen window on the first and the pointer on that monitor's dock edge, then a maximized window on the second and the pointer on its dock edge | `gauges / unredirect.blocks`: docks stopping the compositor from showing a window directly, also printed at each step. 0 is right whenever no dock is drawn over a window that fills its monitor, 1 when one is (the last step; with `PERF_SETTINGS="fullscreen-mode=show"` also the second). `unredirect.unprotected.frames` must be 0: frames in which a dock was painted over such a window with nothing blocking |
| `start-search` | two monitors and a home folder of 6000 files, four in ten with no ending in their name; the start menu is opened and "zz" typed, which only files match | printed at each step (after login, menu open, text typed) and counted from the shell's start: `startmenu.index.runs` (walks of the home folder) and `startmenu.index.files` (entries collected). With the default settings both must stay 0 until text is typed, then be 1 walk and 6067 entries for both docks together. `startmenu.details.lookups` is the files asked about one by one because they were shown, at most 20 per search. `PERF_SETTINGS="start-menu-file-index=login"` and the other `start-menu-file-*` keys show each setting |
| `music` | a stand-in media player (`player.js`) plays for 20 seconds, pauses for 20, then quits and 20 more pass; lyrics off so nothing is fetched | `dock.renders` must be 0, or the run stops with an error: the pill comes and goes without a rebuild of the icons. `timeouts.fired`, `music.position.calls`, `process / main_thread_wakeups` |
| `music-hidden` | a track with a title too long for the pill plays while a maximized window keeps the dock hidden for 12 seconds; then the window closes and the dock comes back | the frames printed at each step: 0 while hidden, and more than 0 once the dock is back, when the title scrolls again |
| `covers` | a player changes song every second for 40 seconds, each with a 640 px cover of its own; the shell draws in software, so the covers it keeps count as its memory | the memory printed before, after 20 and after 40 songs: it must stay about level. At full size every cover adds 1.6 MB |
| `overview` | the overview opened and closed on an empty desktop, then again with a maximized window | the pictures `PERF_SHOTS` saves: the dock must be glass over what is behind it. In `desktop` and `after` that is the wallpaper. In `overview` and `overview-window` it is the overview's dark backdrop, so the dock is a pill a shade lighter than the backdrop: never a black pill, and never the colour of the wallpaper; `log / js_errors` must be 0 |
| `login` | the shell started, then the overview opened and closed | printed and counted from the shell's start: `login.overview.frames`, the frames drawn with the overview on screen between the dock being enabled and the end of GNOME's start-up. `PERF_SETTINGS="show-overview-at-login=true"` shows GNOME's own start for comparison. Frames drawn before the dock is enabled are not counted. In the `PERF_SHOTS` pictures the overview must still open; `log / js_errors` must be 0. The run fails if the dock was not drawn exactly once: GNOME reports a few seconds after the start that the installed apps changed, and none of those on the dock did |
| `zoom-replay` | the same zoom frames and resting poses played in every zoom style, on the left edge and in panel mode | nothing in the result itself: the run saves a recording next to it, for `replay-diff` (see below); `log / js_errors` must be 0 |
| `app-drop` | an app dragged from the app grid and dropped between two dock icons, with the hover zoom on and again with it off | printed for each drop, and counted in whole pixels from the first frame that has the new icon: `drop.zoom.bg.dip.px` and `drop.plain.bg.dip.px`, by how much the background got shorter and grew back; `drop.zoom.bg.jump.px` and `drop.plain.bg.jump.px`, the most its start moved between two frames. All four must be 0 or 1. A drop that closes the gap first gives a dip of over 100 with the zoom and a jump of 26, half a slot, without it; a zoom that resumes with a jerk after the new icon has come in gives a dip of 8. In the `PERF_SHOTS` pictures `dropped-zoom` and `dropped-plain` the app must be in the dock under the pointer; `log / js_errors` must be 0 |
| `settings` | 16 settings that no icon is built from are changed one after the other: effects and animation speeds, the preview size, the panel separator, the padding, the badges and the previews | `dock.renders` must be 0, or the run stops with an error: only a setting the icons are built from rebuilds them |
| `lyrics` | the stand-in player plays for 20 seconds a track whose 10 timed lyric lines come from a seeded cache file | `lyrics.lines` (must stay 10), `lyrics.late.ms` (total delay of the lines), `lyrics.http` (must stay 0), `timeouts.fired` |
| `tools-check` | every test tool used once: typing, a drag with Ctrl, a film, stand-in apps and icons, another extension switched off | all checks `ok`. Run it first when another scenario fails in a way that makes no sense |
| `middle-click` | the icon of a running app clicked with the middle button, with "Middle Click to Close" off and on, and with the middle button set to open windows | all checks `ok`: only the app that was clicked closes, and only with the setting on |
| `blur-follows` | a window opened and closed 3 times with the hover zoom off and 3 times with it on, which makes the dock wider and narrower again | all checks `ok`: the blur is exactly where the dock's background is each time |
| `drop-modules` | an app dragged from the app grid onto the folders behind the dock's apps and let go there, with the hover zoom off and on; then one of the dock's own icons dragged there | all checks `ok`: room is made behind the last app, where it lands, and never among the folders |
| `second-dock` | an app started from the dock on each of two monitors | all checks `ok`: its window comes out of the icon, and GNOME's own animation is not played on top of that |
| `drag-cancel` | an icon dragged off the dock, then one dragged along it, each called off with Escape before the button is let go; then an ordinary click | all checks `ok`: the icons, their order and GNOME's favourites are as before, no copy of the icon stays on the screen, and only the click starts an app |
| `drag-fast` | an icon flung from the first place to the last in 40 ms and let go at once, then flung back and held still; with the hover zoom off and on | all checks `ok`: it is where the pointer was, and when held still it goes there before it is let go |
| `folder-cancel` | an app dragged inside a folder, one dragged out of it and the folder itself dragged off the dock, each called off with Escape | all checks `ok`: the folder, the dock and GNOME's favourites are as before |
| `folder-use` | a folder that stays open while an app is moved in it, apps start and quit, one is dragged in from the dock, one is dropped on the dock between two icons, and another app is clicked | all checks `ok`: icons light up, dots follow the apps, and every app is where it was dropped |
| `folder-pair` | one of the two apps in a folder is dropped on the dock | all checks `ok`: it lands there, the other app takes the place of the folder, and the folder is gone |
| `folder-style` | the look of a folder is reset; then its slider is moved and Escape pressed at once | all checks `ok`: the slider shows the usual value after the reset, and the last move is saved |
| `folder-large` | a folder of 60 apps is opened, scrolled to its end, and its last app clicked | all checks `ok`: the folder stands between the top bar and the dock, and the last app starts |
| `folder-drag` | an app moved inside a folder, one taken out of it, then the folder dropped off the dock; one app in the folder is not installed | all checks `ok`: every app is where it was put, and the one that is not installed is still in the lists |
| `missing-apps` | icons moved, unpinned and pinned while one favourite is not installed, which then is installed again | all checks `ok`: that app keeps its place in GNOME's favourites and comes back to it on the dock |
| `own-apps` | the same on a dock with a list of apps of its own (`independent-dock`) | all checks `ok`: the dock's list keeps the app, and GNOME's favourites are left alone |
| `order-kept` | the dock switched off and on again 3 times with a folder between the icons, then once with a damaged order file | all checks `ok`: the order is the same on the dock and in its file, and a damaged file does no more than lose the order |
| `favorites-outside` | GNOME's favourites reordered, unpinned and pinned with `gsettings`, with a folder between the icons, then an icon moved on the dock | all checks `ok`: the dock follows at once, the folder keeps its place, and both lists agree afterwards |
| `start-order` | apps moved among the start menu's pins and in one of its folders while one of them is not installed; one drag called off with Escape | all checks `ok`: the saved order still has that app |
| `start-menu-use` | a small and a large folder opened in the start menu: an app dragged out of one, the wheel turned in the other; then a search is scrolled, changed, walked with the arrows and typed on | all checks `ok`: the folder stands in the middle and scrolls, new results start at the top, and letters reach the search box |
| `start-recent` | the start menu opened with one recent file, and again after that file was saved once more | both checks `ok`: the card shows the new time |
| `applet-order` | icons of other extensions moved on the panel and in the tray while one of them is away, which then is back | all checks `ok`: the icon comes back to its place |
| `dodge-drag` | a window dragged over the dock and away again without letting go of the button | all checks `ok`: the dock hides and comes back while the window is still being dragged |
| `menu-closed` | the hidden dock called up over a maximized window, an app menu or a folder opened on it, and closed with the pointer away from it, on the screen's edge or on the dock | all checks `ok`: the dock stays while the menu is open and while the pointer is on it, and hides otherwise |
| `panel-menu-closed` | the same in panel mode with the start menu, the tray and the menu for apps that do not fit | all checks `ok`: the panel hides again after each |
| `fullscreen-behind` | a maximized window and a fullscreen one brought to the front in turn, 3 times, with the dock always shown and then hiding | all checks `ok`: the dock is there with its space whenever the maximized window is in front, and gone when the fullscreen one is |
| `fullscreen-space` | a maximized window made fullscreen and back, also before the dock has slid all the way out | all checks `ok`: the space the dock keeps for itself is the same every time |
| `effect-overlap` | a window restored while it is being minimized, the other way round, and the dock switched off meanwhile | all checks `ok`: the window turns round where it is and ends up whole. `PERF_SETTINGS="minimize-effect=snake"` runs it with another effect |
| `fade-overlap` | Show Desktop pressed again while the windows still fade out or in | all checks `ok`: the fade turns round without a blink and no window is left half visible |
| `preview-gone` | a window that closes by itself while the preview or the app menu shows it, and the pointer hopping between two cards | all checks `ok`: its card goes, and the large preview shows the window under the pointer |
| `preview-drop` | an app of the app grid dragged onto its neighbour, before any large preview and after one was left, hopped between and clicked | all checks `ok`: GNOME makes a folder each time, so nothing of the preview is left over the grid to take the drop |
| `zoom-leave` | the pointer leaving the dock in many ways: fast, over a corner, through menus and folders, with a button held down | all checks `ok`: no icon is still zoomed a second later |
| `late-dock` | the dock switched on right after GNOME's start-up is over | all checks `ok`: the overview the session started in is closed, and still opens and closes with Super |
| `panel-space` | on the panel: texts of other extensions that get longer and shorter, an icon added on the left, more workspaces, smaller icons | all checks `ok`: every text is whole, also in each picture of a film while it grows, and nothing stands over anything else. Run it with `PERF_SETTINGS="dock-position=LEFT"`, `"full-width=true"` and `PERF_MONITORS=2` as well |
| `panel-keyboard` | two keyboard layouts, then one, then panel mode switched off | all checks `ok`: the layout is on the panel only while there are two, and back in the top bar afterwards |
| `tray-stays` | icons moved between the tray and the panel, and other extensions coming and going, while the tray or a menu is open | all checks `ok`: it stays open, and a click elsewhere still closes it |
| `tray-changes` | the icon size changed in panel mode, an icon moved to the panel and the tray tidied up from the settings; then icons come and go while the menu of one in the tray is open | all checks `ok`: every part of the panel follows the size, the tray holds all icons again, and the menu stays open |
| `banners` | a notification in panel mode, then GNOME's banners moved to the right as another extension may do | both checks `ok`: the banner is above the panel first, and where the extension wants it after |
| `applet-drag` | an icon of another extension dragged along the panel while a new one arrives; then two go away and panel mode is switched off | all checks `ok`: the icon stays at the pointer and lands where it is let go, and nothing is written to the log |
| `tray-clicks` | a tray icon clicked after a drag that was called off, with each mouse button, and slowly | all checks `ok`: each click reaches the icon once |
| `cover-switch` | two songs, the second with a cover that takes three seconds to load, and back to the first before it is there | all checks `ok`: the first song keeps its own cover |
| `trash-empty` | two files put in the Trash, then "Empty Trash" chosen from the menu of the Trash on the dock 3 times: called off with Escape, with Cancel, and confirmed | all checks `ok`: it asks first, nothing is deleted when it is called off, and the Trash is empty after the button |
| `preview-buttons` | a window maximized, restored, minimized, brought back and closed with the buttons on its card, in the preview and again in the app menu | all checks `ok`: each button does that to the window |
| `accent-color` | GNOME's accent color changed while two apps on the dock have a badge, one from a count and one from a notification; then the badges given a color of their own | all checks `ok`: both badges have the accent color each time, and keep their own when the accent changes |
| `monitor-off` | two monitors; the second switched off and on again, then the first | all checks `ok`: every monitor that is on has one dock in its middle, that dock starts an app there, a window of the monitor that went is on the other one, and the icons are as before |
| `start-find` | an app, a file and a sum typed into the start menu | all checks `ok`: the app is the best match and Enter starts it, a click and Enter open the file with a stand-in editor, and the sum shows its result |

`trash-empty` needs `bwrap`. GNOME's Trash is not one folder: it also has what
is in the trash folder of every drive of this computer. The scenario runs in a
sandbox that has empty folders in place of those and of the places where drives
are mounted, so that its Trash holds nothing but its own two files, and it
stops before it empties anything else.

Run `trash-empty` on its own, not next to another scenario. GNOME's Trash
service starts late in a session and needs a file watch of its own, and Linux
gives one user only so many (`fs.inotify.max_user_instances`, often 128). A
session takes about 23, on top of what the desktop you work in has taken. When
none is left the Trash never lists the two files, and the scenario stops there.

`PERF_IDLE_SECONDS` changes the length of `idle`. `PERF_RESULTS_DIR` changes
where results are saved. `PERF_KEEP_LOG=<file>` keeps a copy of the shell's
log, shutdown included, which is otherwise deleted with the session.

`PERF_SHOTS=<folder>` saves a picture of the screen as `end.png` when the
scenario is over, so the result can be looked at and not only counted. Inside
a scenario, `shot <name>` saves one at that moment as `<name>.png`; without
`PERF_SHOTS` it does nothing.

`PERF_MONITORS=2` runs a scenario with two monitors, each with its own dock:
`PERF_MONITORS=2 tools/measure.sh run music two-docks`. Compare it with a
one-monitor run to see what a second dock adds; `gauges / music.services` must
stay 1.

`PERF_SCALE=2` runs a scenario on a screen with twice the pixels at twice the
scale: everything keeps its place and size, so the scenarios work as they are,
and the pictures show whether icons and text are sharp. One monitor only.

`PERF_SETTINGS="key=value key=value"` sets extra extension settings on top of
the scenario's own, for a one-off variant. Give such a run its own label:

```
PERF_SETTINGS="clock-position=END full-width=false" tools/measure.sh run clock clock-at-end
```

## Checking that the zoom looks the same

The numbers above say what a change costs. `zoom-replay` says whether it changed
what the dock shows. Run it before and after a change that should leave the hover
zoom alone, then compare the two recordings:

```
tools/measure.sh run zoom-replay before
# ...make the change...
tools/measure.sh run zoom-replay after
tools/measure.sh replay-diff before after
```

A recording is the folder `tools/results/zoom-replay/<label>.replay`. It holds
two kinds of files:

- `frames-<name>.json`: scripted zoom frames. The pointer is moved along the
  dock in numbers only, with a clock of its own, and after every frame the size,
  place and angle of each icon, its indicator and the background are written
  down. The screen is laid out before each frame, as the shell does before every
  frame it draws. The same dock gives the same numbers on every run and every
  machine.
- `pose-<name>.json` and `pose-<name>.png`: the real pointer is put on an icon,
  the zoom and the preview are left to finish, and the same values are written
  down with the place of the preview and a picture of the screen.

`replay-diff` prints one line for each file and ends with `The two recordings
are the same.` when every value and every pixel matches. Two runs of the same
code do match, so any difference comes from the change, or from the machine:

- The clock and the status icons are left out of the pictures.
- The Trash icon is drawn full when a trash folder on the machine has something
  in it. If that changed between the two runs, a few hundred pixels differ at
  that icon in every picture, the one of the dock at rest included.
- In panel mode the status icons are part of the dock. If one came or went
  (Bluetooth does), the dock has another width and the panel files are reported
  as `LAYOUT`.

In both cases run the two again, one right after the other. `--values=N` and
`--pixels=N` accept differences up to N, for a change that is meant to move
things slightly.

The scripted frames need a second extension, `tools/probe`, which `measure.sh`
loads next to the dock for this scenario, for `preview-drop` and for `app-drop`, where it finds an
app-grid icon to drag and watches the dock's background frame by frame. It
calls the dock's own frame function and reads the dock's actors; it is not part
of the extension and is never packed.

## Checking what the dock does

Some scenarios check the result themselves. They print `ok` or `WRONG` for each
check, go on to the end, and the run fails if anything was wrong. These helpers
in `measure.sh` need `WITH_PROBE=1` in the scenario's `settings_<name>`:

| Helper | What it does |
|---|---|
| `expect <what> <wanted> <found>` | one check |
| `state <jq filter>` | reads what the dock and the shell show now: icons and their places, what else is on the panel, favourites, folders, open menus, hidden or not, windows, and with more monitors where each dock is (`probe/inspect.js`) |
| `probe_value 'find <words>' <jq filter>` | finds the places on the screen that show a text, or an icon by its full name, such as `window-close-symbolic` |
| `on_screen <words>` | whether something on the screen shows that text |
| `has_color <picture> <x>,<y> <w>x<h> <#rrggbb>` | whether that part of a picture has a color (`count-color.js`) |
| `film <name> <x>,<y> <w>x<h> <ms>`, `film_stop` | films a part of the screen while the scenario goes on; the pictures and the state at each go to `<label>.replay/<name>` |
| `filmed <name> <jq filter>` | reads what a film saw |
| `probe_request 'slow <factor>'` | slows the shell's animations, for a film with more of each |
| `probe_request 'applet add\|text\|remove <name> ...'` | a stand-in for another extension's icon in the top bar, with a text, an icon (`icon:<name>`) or a picture without a name (`picture`) (`probe/applets.js`) |
| `drag_icon <x> <y> <to-x> <to-y> [last step...]` | a slow drag that is let go at the end, or ends with the steps given; `icon <n>` and `in_folder <n>` give the place of a stand-in app |
| `on_dock`, `short <jq filter>` | the order of the stand-in apps on the dock, or in any list of the state, as `1 2 gone 3` |
| `drag_window <name> <x> <y> <dy>`, `while_moving <name> <hidden>` | films a window dragged with Super and the mouse; whether the dock was hidden, or shown, while it still moved |
| `on_hidden_dock <jq filter> <button>`, `check_closing`, `check_staying` | calls the hidden dock up and clicks an icon; whether the dock goes with the menu, or stays under the pointer |
| `misplaced`, `check_place <label> <applet>` | what on the panel stands over something else or outside it; whether that icon's text is whole as well |
| `open_tray`, `click_tray <step...>` | opens the tray; does the steps on the first icon in it |
| `click_text <words> [button]` | clicks what shows that text, such as an entry of a menu |
| `stand_in_apps <count>` | in `settings_<name>`: apps that open a plain window, pinned to the dock, so that no real app is started |

`WITH_BYSTANDER=1` loads another extension (`bystander`) before the dock, to be
switched off and on, and `LATE_DOCK=1` switches the dock on only once GNOME has
started.

A check can hold because nothing happened at all. Check first that the action
took place, as `drag-cancel` does with `the drag began`.

The driver's pointer disappears when `drive` ends. The dock gets no pointer
until the next one, so read what depends on it while the driver still runs. End
the driver's steps with `until:<file>` and make that file once you have looked,
as `check_staying` does; a fixed `sleep` is too short on a busy computer.
Meanwhile ask the shell one thing at a time: two `state` calls at once spoil
each other's answer. A pointer that disappears over a window comes back without
a cursor, which the dock takes for a game that hides the pointer: end over the
desktop or the top bar.

The driver's keyboard and pointer also go when `drive` ends. A shell that is
busy, as it is while the start menu reads 6000 files in `start-search`, hears
of a click or a key press after the device that sent it is gone, and GNOME's
own `keyboard.js` then logs a critical warning (`MetaInputDeviceNative ...
has been already disposed`). End such a `drive` with a short `sleep:300`.

## Looking at the pictures

`sheet.js` puts pictures next to each other in one: all of a film, or a before
and an after.

```
gjs -m tools/sheet.js drag.png --columns=4 --most=12 tools/results/drag-cancel/fix.replay/off-the-dock
gjs -m tools/sheet.js dock.png --columns=2 --crop=400,900,1120,180 before/end.png after/end.png
```

`replay-diff.js` also compares two folders of `PERF_SHOTS` pictures. Leave out
the top bar, which has the clock and the status icons:

```
gjs -m tools/replay-diff.js before after --ignore=0,0,1920,32
```

## Adding a scenario

In `measure.sh`, add a line to `SCENARIOS` and a function `scenario_<name>`
(dashes in the name become underscores). An optional `settings_<name>` runs
before the shell starts and can change settings with `ext_set <key> <value>`.

To count something new, call `Perf.count`, `Perf.gauge` or
`Perf.begin`/`Perf.end` in the extension, guarded by `if (Perf.enabled)` on hot
paths.

## Limits

- Memory (`pss_kb`) is still falling from start-up when a scenario begins, so
  it is not a usable before/after number yet.
- The headless shell has one 1920x1080 monitor, no network share and an empty
  home folder. Scenarios that need those do not exist yet.
- The shell log of most runs holds five GLib critical lines, starting with
  `g_settings_get_value: assertion 'G_IS_SETTINGS (settings)' failed`. They
  come from GNOME Shell itself, when the driver's first key press arrives, and
  on a busy computer sometimes with a later key press as well: a headless shell
  with no extension at all prints them too, and it prints none when no key is
  sent. They are left out of `log / gjs_criticals`, of
  `gjs_criticals_at_shutdown` and of the scenarios that check for new warnings.
- Only the GNOME version of this computer is tested, and there is no touch input.
- The driver's clicks do nothing in the window of an app, such as the dock's
  preferences; the pointer hovers there and the keyboard works. So no scenario
  uses the preferences.
- The real status icons of the computer show in panel mode, so two pictures of
  the panel are comparable only when the same ones are there.
- GNOME shows a sharing icon while the driver is connected. The probe hides it,
  because in panel mode it moves every icon; without the probe it is there.
- `zoom-replay` covers the hover zoom: icons, indicators, background and the
  preview's place. Drags, the music pill and the context menu are not in it; film those.
- The counters are off unless the shell is started with `TARE_DOCK_PERF=1`.
  When they are on, the extension answers requests written to
  `$XDG_RUNTIME_DIR/tare-dock-perf/request`; nothing is watched or written
  otherwise.
