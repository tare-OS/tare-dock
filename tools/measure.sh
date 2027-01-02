#!/usr/bin/env bash
# ==============================================================================
# Measures what the dock costs, one scenario at a time.
#
#   tools/measure.sh list
#   tools/measure.sh run <scenario> [label]
#   tools/measure.sh compare <scenario> <before-label> <after-label>
#   tools/measure.sh replay-diff <before-label> <after-label>
#
# "run" copies the working tree into a temporary folder and loads it in a
# headless GNOME Shell with its own D-Bus session, settings, home and runtime
# folders, so the desktop you are working in is never touched and no log-out is
# needed. It plays the scenario with injected input, then writes
#   tools/results/<scenario>/<label>.json
# The label defaults to the short commit hash, plus "-dirty" when the working
# tree has uncommitted changes.
#
# Each result holds three kinds of numbers:
#   process   CPU time, main-thread wake-ups and memory of the shell, from /proc
#   log       errors and window-manager warnings the shell printed
#   counters, timers, gauges
#             what the extension counted itself (src/core/Perf.js); these are
#             exact and do not depend on how busy the machine is
#
# The "zoom-replay" scenario also saves, next to its result, every value the dock
# showed and pictures of it; "replay-diff" compares two such recordings exactly.
#
# Needs: gnome-shell, dbus-run-session, gsettings, glib-compile-schemas, gjs, jq
# ==============================================================================
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "${HERE}/.." && pwd)
RESULTS_DIR="${PERF_RESULTS_DIR:-${HERE}/results}"
MONITOR="1920x1080"
# PERF_SCALE=2 runs a scenario on a screen with twice the pixels, scaled so that everything keeps
# its place and size and only gets sharper.
SCALE="${PERF_SCALE:-1}"
# Monitors laid out side by side, each with its own dock. A scenario's settings_<name>
# may ask for more; PERF_MONITORS sets it for any scenario.
MONITOR_COUNT="${PERF_MONITORS:-1}"
# A scenario's settings_<name> sets this to 1 to keep what was counted while the shell
# started, for work the dock does at login.
COUNT_FROM_START=0
WAYLAND_NAME="wl-tare-perf"
SETTLE_SECONDS=5
# The two apps the notifications scenario puts on the dock.
COUNTING_APP="org.gnome.Calculator.desktop"
NOTIFYING_APP="org.gnome.TextEditor.desktop"
# Misuse of an object the shell reports without a JavaScript error, such as touching a destroyed one.
GJS_CRITICAL='Gjs-CRITICAL|-CRITICAL \*\*|already (disposed|finalized)'
# GNOME Shell's own, once for each app window still open when it exits: Mutter destroys those
# windows after the shell's global object is gone, and the shell's compositor plugin asks for it.
# A GObject critical follows each, and that one GJS_CRITICAL counts.
GNOME_WINDOW_AT_EXIT="shell_global_get: assertion 'the_object' failed"
# GNOME Shell's own five, which come with a key press of the driver: with the first one, and on a
# busy computer with a later one as well. A headless shell with no extension prints them too.
GNOME_AT_KEY_PRESS="g_settings_get_value: assertion 'G_IS_SETTINGS \(settings\)' failed"
GNOME_AT_KEY_PRESS+="|g_variant_get_type: assertion 'value != NULL' failed"
GNOME_AT_KEY_PRESS+="|g_variant_type_is_subtype_of: assertion 'g_variant_type_check \(type\)' failed"
GNOME_AT_KEY_PRESS+="|g_variant_get_boolean: assertion 'g_variant_is_of_type \(value, G_VARIANT_TYPE_BOOLEAN\)' failed"
GNOME_AT_KEY_PRESS+="|g_variant_unref: assertion 'value != NULL' failed"
IDLE_SECONDS="${PERF_IDLE_SECONDS:-60}"

# A second extension that reads what the dock shows (tools/probe). A scenario's
# settings_<name> sets WITH_PROBE to 1 to have it loaded; no other scenario runs with it.
PROBE_UUID="tare-dock-probe@tare-os"
WITH_PROBE=0
# Another extension with a top-bar icon (tools/bystander), switched on before the dock. A
# scenario's settings_<name> sets WITH_BYSTANDER to 1 to have it loaded.
BYSTANDER_UUID="tare-dock-bystander@tare-os"
WITH_BYSTANDER=0
# A scenario's settings_<name> sets this to 1 to have the dock switched on only once GNOME's
# start-up is over. The overview the shell starts in is then left as it is.
LATE_DOCK=0
# How many checks of the scenario did not hold, see expect.
WRONG_CHECKS=0
# Where the scenario that records the dock puts its files; set for each run.
REPLAY_DIR=""

# Top-level names that are not part of the running extension.
NOT_STAGED=(tests media po tools build node_modules "*.zip" "*.md" Makefile LICENSE)

SCENARIOS=(
	"idle:Nothing happens for ${IDLE_SECONDS} seconds: timer wake-ups, CPU and memory at rest"
	"clock:Clock at the right end of a full-width dock, 10 windows opened and closed: clock widgets and timers left alive"
	"pointer-away:Pointer moves 1200 steps far from the dock: cost per motion event"
	"hover:Pointer sweeps along the dock 8 times: cost per zoom frame, settle animations"
	"windows:Windows opened, closed, focused and minimized: dock-model computes per window event"
	"minimize-none:Minimize effect off, one window minimized and restored 5 times: completions per minimize"
	"minimize-monitor:Two monitors, a window on the second one minimized and restored: effects that fly to another monitor's dock"
	"dock-toggle:A window raised, minimized and restored through its dock icon: animations blocked afterwards"
	"quick-launch:Super+1 pressed 6 times with the shell's own Super+1 shortcut left on: presses that reach the dock"
	"module-launch:The Trash opened through its dock icon: how long the launch call holds up the shell"
	"panel-hover:Top-bar items on a dock that is not full width, icons hovered and left 6 times with 6 layout requests after each leave: starts of the background's settle animation"
	"preview-close:A preview shown and left 5 times: starts of its fade-out"
	"preview-rest:A preview shown and the pointer left on its icon for 15 seconds: wake-ups while nothing moves"
	"preview-toggle:A preview shown, hover zoom and previews switched off, previews switched back on, icons hovered again: errors and preview blurs left behind"
	"peek:A window preview hovered until the window itself shows, then left, 3 times: window clones left attached"
	"window-move:12 windows open and one of them moved with the keyboard across the dock and back: cost of each auto-hide check"
	"notifications:Unread counts and notifications arrive for apps on and off the dock: dock rebuilds against badge changes"
	"fullscreen-bypass:Two monitors, a fullscreen window on the first: docks that stop the compositor from bypassing itself for that window"
	"start-search:Two monitors, a home folder of 6000 files, the start menu opened and \"zz\" typed: walks of the home folder and entries held at each step"
	"music:A media player plays for 20 seconds, pauses for 20, then quits and 20 more pass: timers and D-Bus calls in each state"
	"music-hidden:A track with a title too long for the pill plays while a maximized window keeps the dock hidden: frames spent scrolling a title nobody sees"
	"covers:40 songs with a cover each, one a second: memory the shell keeps for the covers"
	"overview:The overview opened and closed, empty and with a maximized window: the dock's glass in the overview"
	"login:The shell started, then the overview opened and closed: frames in which the overview shows during login"
	"zoom-replay:The same zoom frames and resting poses played in every zoom style, on the left edge and in panel mode: every value the dock shows and pictures of it, to compare two versions exactly"
	"lyrics:A media player plays a track with 10 timed lyric lines for 20 seconds: lines shown and timers fired"
	"app-drop:An app dragged from the app grid onto the dock, with hover zoom on and then off: how far the dock's background shrinks or jumps when the icon appears"
	"middle-click:Running apps clicked on the dock with the middle button, with \"Middle Click to Close\" off and on: which windows are left"
	"blur-follows:Windows opened and closed, which makes the dock wider and narrower again, with hover zoom off and on: whether the blur follows its background"
	"drop-modules:An app dropped on the folders and the Trash on the dock, and one of the dock's own icons dragged over them: where it lands"
	"second-dock:An app started from the dock on each of two monitors: the way its window opens"
	"tools-check:Every test tool used once: typing, a drag with Ctrl, the state, a film, stand-in icons, another extension switched off"
	"drag-cancel:An icon dragged off the dock and along it, each time called off with Escape: pinned apps and their order"
	"drag-fast:An icon dragged along the dock faster than the icons make room, with hover zoom on and off: where it lands"
	"folder-cancel:Apps dragged inside a folder, out of it and off the dock with it, each time called off with Escape: the folder, the dock and the favourites"
	"folder-use:A dock folder that stays open while an app is moved in it, apps start and quit, one is dragged in from the dock and one out onto it"
	"folder-pair:One of the two apps in a dock folder dropped on the dock: where both land, and that the folder is gone"
	"folder-style:The look of a dock folder reset, then a slider moved right before the folder closes: what the sliders show and what is saved"
	"folder-large:A dock folder of 60 apps opened and scrolled to its end: where it stands and whether the last app can be started"
	"folder-drag:An app moved inside a folder and one taken out of it, then the folder dropped off the dock, with an app in it that is not installed"
	"missing-apps:Icons moved, unpinned and pinned while one favourite is not installed, which then is installed again: its place"
	"own-apps:Icons moved and unpinned on a dock with a list of apps of its own, one of them not installed: that list, and GNOME's, which stays as it is"
	"order-kept:The dock switched off and on again, with a folder between the icons, and once with a damaged file: the order on the dock and in its file"
	"favorites-outside:The favourites changed by something other than the dock, with a folder in between: the order on the dock"
	"start-order:Apps moved among the start menu's pins and in one of its folders while one of them is not installed: the saved order"
	"start-menu-use:The start menu with a large folder: an app dragged out, the wheel, the arrows and typing on after them: what it shows at each step"
	"start-recent:The start menu opened, and again after a recent file was saved once more: the time on its card"
	"applet-order:Icons of other extensions moved on the panel and in the tray while one of them is away, which then is back: its place"
	"dodge-drag:A window dragged with the mouse over the dock and away again, without letting go: when the dock hides and comes back"
	"menu-closed:The hidden dock called up over a maximized window, an app menu or a folder opened on it and closed away from it: the dock hides again"
	"panel-menu-closed:The same in panel mode with the start menu, the tray and the menu for apps that do not fit: the panel hides again"
	"fullscreen-behind:A maximized window in front of a fullscreen one, 3 times, with the dock always shown and then hiding: where the dock stands and the space it keeps"
	"fullscreen-space:A maximized window made fullscreen and back, also before the dock has slid out: the space the dock keeps"
	"effect-overlap:A window restored while it is being minimized, the other way round, and the dock switched off meanwhile: what is left of the window effects"
	"fade-overlap:Show desktop pressed again while the windows still fade out or in: what is left of the fade"
	"preview-gone:A window that closes by itself while the preview or the app menu shows it, and the pointer hopping between two cards: the cards and the large preview"
	"preview-drop:Two apps of the app grid dragged onto each other after the large preview was left, hopped between and clicked: whether they make a folder"
	"zoom-leave:The pointer leaves the dock in 15 ways, through menus, folders and with a button held down: icons that stay zoomed"
	"panel-space:Texts of other extensions that get longer and shorter, an icon added on the left, and more workspaces: whether all of it has its place on the panel"
	"panel-keyboard:Two keyboard layouts, then one, then panel mode off: the layout shown on the panel"
	"tray-stays:Icons moved between tray and panel, and other extensions coming and going, while the tray or a menu is open: whether it stays open"
	"tray-changes:The icon size changed, the tray tidied up from the settings, and icons that come and go while a menu in the tray is open"
	"banners:A notification in panel mode, before and after another extension moves GNOME's banners: where it shows"
	"applet-drag:An icon of another extension dragged along the panel while a new one arrives, then panel mode switched off after two of them went away"
	"tray-clicks:A tray icon after a drag that was called off, and clicked with each mouse button and slowly: what reaches it"
	"cover-switch:Back to the first song while the second one's cover is still loading: the cover that is shown"
	"late-dock:The dock switched on right after GNOME's start-up: an overview left open"
	"trash-empty:The Trash emptied from its menu on the dock: the question before it, and what Cancel, Escape and the button do"
	"preview-buttons:A window maximized, restored, minimized and closed with the buttons on its card, in the preview and in the app menu"
	"accent-color:The accent color changed while two apps on the dock have a badge: whether the badges follow, and keep a color of their own"
	"monitor-off:The second monitor, then the first, switched off and on again: where the docks are and whether they still work"
	"start-find:An app, a file and a sum typed into the start menu: what is found and what opens"
	"settings:16 settings that no icon is built from, changed one after the other: dock rebuilds against settings changes"
)

SHELL_PID=""
WINDOW_PIDS=()

die() {
	echo "Error: $*" >&2
	exit 1
}

scenario_names() {
	local entry
	for entry in "${SCENARIOS[@]}"; do
		echo "${entry%%:*}"
	done
}

is_scenario() {
	local name
	for name in $(scenario_names); do
		[ "${name}" = "$1" ] && return 0
	done
	return 1
}

require_tools() {
	local tool
	for tool in gnome-shell dbus-run-session gsettings glib-compile-schemas gjs jq; do
		command -v "${tool}" >/dev/null 2>&1 || die "${tool} is required."
	done
}

default_label() {
	local label
	label=$(git -C "${REPO}" rev-parse --short HEAD 2>/dev/null || echo "worktree")
	if [ -n "$(git -C "${REPO}" status --porcelain 2>/dev/null)" ]; then
		label="${label}-dirty"
	fi
	echo "${label}"
}

# ------------------------------------------------------------------------------
# Scenarios. Each one is a function named scenario_<name> (dashes as
# underscores); an optional settings_<name> runs before the shell starts.
# ------------------------------------------------------------------------------

drive() {
	gjs -m "${HERE}/driver.js" "$@"
}

ext_set() {
	gsettings --schemadir "${EXT_DIR}/schemas" set "${SCHEMA_ID}" "$1" "$2"
}

# open_window <title> [fullscreen|maximized]
open_window() {
	gjs -m "${HERE}/window.js" "$@" >/dev/null 2>&1 &
	WINDOW_PIDS+=("$!")
}

# stand_in_apps <count>: makes that many apps of its own and pins them to the dock. They
# open a plain window, so a scenario neither depends on what is installed nor starts a real app.
stand_in_apps() {
	local pictures=(aurora sunset cyberpunk minimal abstract-dark) ids="" i
	mkdir -p "${XDG_DATA_HOME}/applications"
	for ((i = 1; i <= $1; i++)); do
		printf '[Desktop Entry]\nType=Application\nName=Stand-in %s\nIcon=%s\nExec=gjs -m "%s" "Stand-in %s" --app=tare-app-%s\n' \
			"${i}" "${REPO}/icons/glass-preset-${pictures[(i - 1) % ${#pictures[@]}]}.svg" "${HERE}/window.js" "${i}" "${i}" \
			>"${XDG_DATA_HOME}/applications/tare-app-${i}.desktop"
		ids="${ids:+${ids}, }'tare-app-${i}.desktop'"
	done
	gsettings set org.gnome.shell favorite-apps "[${ids}]"
}

# expect <what> <wanted> <found>: notes whether a check held. The scenario goes on, so that one
# run shows everything that is wrong, and the run fails at the end.
expect() {
	if [ "$2" = "$3" ]; then
		echo "    ok     $1"
	else
		echo "    WRONG  $1: should be '$2', is '$3'"
		WRONG_CHECKS=$((WRONG_CHECKS + 1))
	fi
}

# state <jq filter>: a part of what the dock and the shell show now (tools/probe/inspect.js).
state() {
	probe_value state "$1"
}

# film <name> <x>,<y> <width>x<height> <every-ms>: films a part of the screen until film_stop,
# into <label>.replay/<name> next to the result.
film() {
	probe_request "film ${REPLAY_DIR}/$1 $2 $3 $4"
}

# filmed <name> <jq filter>: a part of what a film saw, to check what happened on the way.
filmed() {
	jq -r "$2" "${REPLAY_DIR}/$1/film.json"
}

film_stop() {
	echo "    filmed $(probe_value film-stop '"\(.frames) pictures in \(.ms) ms"')"
}

close_windows() {
	local pid
	for pid in "${WINDOW_PIDS[@]}"; do
		kill "${pid}" 2>/dev/null || true
		wait "${pid}" 2>/dev/null || true
	done
	WINDOW_PIDS=()
}

scenario_idle() {
	sleep "${IDLE_SECONDS}"
}

settings_clock() {
	ext_set show-clock true
	ext_set full-width true
	ext_set clock-position RIGHT_END
}

scenario_clock() {
	local i
	for i in {1..10}; do
		open_window "perf ${i}"
		sleep 1
		close_windows
		sleep 1
	done
	sleep 10
}

scenario_pointer_away() {
	local i
	drive home move:300,200
	for i in {1..10}; do
		drive sweep:1200,0,60,8 sweep:-1200,0,60,8
	done
}

scenario_hover() {
	local i
	drive home move:660,1045 sleep:300
	for i in {1..4}; do
		drive sweep:600,0,80,10 sweep:-600,0,80,10
	done
	drive move:0,-600 sleep:1500
}

scenario_windows() {
	local i
	for i in {1..10}; do
		open_window "perf ${i}"
		sleep 1
		close_windows
		sleep 1
	done

	open_window "perf a"
	sleep 1
	open_window "perf b"
	sleep 1
	for i in {1..10}; do
		drive key:Alt_L+Tab sleep:400
	done
	for i in {1..5}; do
		drive key:Super_L+h sleep:800 key:Alt_L+Tab sleep:800
	done
	close_windows
	sleep 1
}

# Lyrics are off so the run stays offline; the stand-in player has no cover art.
settings_music() {
	ext_set music-pill-lyrics false
}

scenario_music() {
	gjs -m "${HERE}/player.js" 20 20
	sleep 20
	# The pill is loaded, shown and hidden again. Only the space it takes changes, no icon does.
	local renders
	renders=$(perf_request snapshot | jq -r '.counters["dock.renders"] // 0')
	[ "${renders}" = 0 ] || die "the dock was rebuilt ${renders} times for the Music Pill, though no icon changed"
}

# The lyrics come from a cache file written here, so nothing is fetched.
settings_music_hidden() {
	settings_music
}

marquee_frames() {
	perf_request snapshot | jq '.counters["marquee.frames"] // 0'
}

scenario_music_hidden() {
	open_window "perf" maximized
	sleep 2
	gjs -m "${HERE}/player.js" 22 1 "A track title that is much too long to fit in the music pill of the dock" &
	local player=$!
	sleep 12
	shot 1-hidden
	echo "    frames scrolled, dock hidden for 12 seconds: $(marquee_frames)"
	close_windows
	sleep 5
	shot 2-back
	sleep 1
	shot 3-back
	echo "    frames scrolled, dock back for 6 seconds: $(marquee_frames)"
	wait "${player}"
}

# Drawn in software, so the pictures the shell keeps count as its own memory and not as the graphics card's.
settings_covers() {
	settings_music
	export LIBGL_ALWAYS_SOFTWARE=1
}

proc_anon_mb() {
	echo $(($(proc_field Anonymous "/proc/${SHELL_PID}/smaps_rollup") / 1024))
}

# COVER_DIR=<folder> uses the covers in that folder, 1.png and up, instead of plain ones.
scenario_covers() {
	local covers="${COVER_DIR:-${PERF_WORK}/covers}" i
	mkdir -p "${covers}"
	echo "    memory before the first song: $(proc_anon_mb) MB"
	gjs -m "${HERE}/player.js" 41 4 "Song" "${covers}" &
	local player=$!
	for i in 20 40; do
		sleep 20
		echo "    memory after ${i} songs with a cover each: $(proc_anon_mb) MB"
	done
	sleep 3
	shot 1-paused
	wait "${player}"
}

settings_lyrics() {
	local dir="${XDG_CACHE_HOME}/${UUID}"
	mkdir -p "${dir}"
	jq -n '{
		"perf track::perf artist": {
			synced: true,
			offset: 0,
			lines: [range(1; 20; 2) | { time: (. * 1000), text: "perf line \(.)" }]
		}
	}' >"${dir}/lyrics_cache.json"
}

scenario_lyrics() {
	gjs -m "${HERE}/player.js" 20 5
}

settings_login() {
	COUNT_FROM_START=1
}

# The overview is opened afterwards to show that closing it during login leaves it working.
scenario_login() {
	local counters renders
	counters=$(perf_request snapshot | jq '.counters')
	echo "    overview frames during login: $(jq '.["login.overview.frames"] // 0' <<<"${counters}")"
	# No icon changes here, also not when GNOME says a few seconds later that the installed apps did.
	renders=$(jq -r '.["dock.renders"] // 0' <<<"${counters}")
	[ "${renders}" = 1 ] || die "the dock was drawn ${renders} times during login, and once is enough"
	shot login-desktop
	drive key:Super_L sleep:1500
	shot login-overview
	drive key:Super_L sleep:1500
	shot login-after
}

scenario_overview() {
	shot desktop
	drive key:Super_L sleep:1500
	shot overview
	drive key:Super_L sleep:1500
	shot after
	# A window behind the dock leaves the glass with the other windows when the overview opens.
	open_window overview-window maximized
	sleep 2
	drive key:Super_L sleep:1500
	shot overview-window
	drive key:Super_L sleep:1500
}

settings_minimize_none() {
	ext_set minimize-effect none
}

scenario_minimize_none() {
	local i
	open_window "perf a"
	sleep 1
	open_window "perf b"
	sleep 1
	for i in {1..5}; do
		drive key:Super_L+h sleep:800 key:Alt_L+Tab sleep:800
	done
	close_windows
	sleep 1
}

# No pinned apps, so the first test window is the dock's first icon and Super+1
# does what a click on that icon does.
# A slow effect, so that a picture can be taken half way.
settings_minimize_monitor() {
	MONITOR_COUNT=2
	ext_set window-effect-speed 1500
}

# The window opens on the monitor the pointer is on.
scenario_minimize_monitor() {
	drive home move:1900,400 move:900,0 sleep:300
	open_window "perf a"
	sleep 3
	shot 1-open
	drive key:Super_L+h sleep:250
	shot 2-minimizing
	sleep 2
	drive key:Alt_L+Tab sleep:250
	shot 3-restoring
	sleep 2
	close_windows
	sleep 1
}

settings_dock_toggle() {
	gsettings set org.gnome.shell favorite-apps "[]"
}

scenario_dock_toggle() {
	# The icon of a window that is open but not focused: raises it.
	open_window "perf a"
	sleep 1
	open_window "perf b"
	sleep 1
	drive key:Super_L+1 sleep:2000
	close_windows
	sleep 1

	# The icon of the focused window, then of the minimized one.
	open_window "perf c"
	sleep 1
	drive key:Super_L+1 sleep:1500 key:Super_L+1 sleep:2000
	close_windows
	sleep 1
}

# No pinned apps, so the test window is the dock's first icon and the shell's own
# Super+1 has nothing to open.
settings_quick_launch() {
	gsettings set org.gnome.shell favorite-apps "[]"
}

scenario_quick_launch() {
	local i
	open_window "perf a"
	sleep 1
	for i in {1..3}; do
		drive key:Super_L+1 sleep:1200 key:Super_L+1 sleep:1200
	done
	close_windows
	sleep 1
}

# No pinned apps, so the Trash is the dock's first icon and Super+1 does what a
# click on it does. Folders open with a stand-in that notes what it was asked to
# open and exits, so no file manager starts.
settings_module_launch() {
	local handler="${XDG_DATA_HOME}/tare-perf-open.sh"
	gsettings set org.gnome.shell favorite-apps "[]"
	mkdir -p "${XDG_DATA_HOME}/applications"
	# shellcheck disable=SC2016
	printf '#!/bin/sh\necho "$1" >>"%s"\n' "${XDG_RUNTIME_DIR}/tare-perf-opened" >"${handler}"
	chmod +x "${handler}"
	printf '[Desktop Entry]\nType=Application\nName=Perf Folder Handler\nExec=%s %%u\nMimeType=inode/directory;\n' "${handler}" \
		>"${XDG_DATA_HOME}/applications/tare-perf-folders.desktop"
	printf '[Default Applications]\ninode/directory=tare-perf-folders.desktop\n' >"${XDG_CONFIG_HOME}/mimeapps.list"
}

scenario_module_launch() {
	drive key:Super_L+1 sleep:3000
	grep -q '^trash:' "${XDG_RUNTIME_DIR}/tare-perf-opened" 2>/dev/null || die "the Trash was never opened"
	# The stand-in opens no window, so the click leaves the dock's icons as they were.
	local renders
	renders=$(perf_request snapshot | jq -r '.counters["dock.renders"] // 0')
	[ "${renders}" = 0 ] || die "the dock was rebuilt ${renders} times after the click, though no icon changed"
}

settings_panel_hover() {
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
}

scenario_panel_hover() {
	local count nudge
	drive home sleep:500
	shot 1-at-rest
	for ((count = 0; count < 6; count++)); do
		drive home move:700,1045 sleep:300 sweep:160,0,16,10 sleep:400
		[ "${count}" -ne 0 ] || shot 2-hovered
		drive move:0,-600
		# A style setting that leaves the dock's size alone stands in for a
		# top-bar item asking for a new layout while the background settles.
		for nudge in 91 92 91 92 91 92; do
			ext_set context-menu-opacity "${nudge}"
		done
		sleep 1.2
	done
}

scenario_preview_close() {
	local count
	for ((count = 0; count < 5; count++)); do
		drive home move:900,1045 sleep:1500 move:0,-500 sleep:1200
	done
}

# The pointer does not move after the first second and a half, so every wake-up
# in the rest is the dock's own doing.
scenario_preview_rest() {
	local before
	drive home move:900,1045 sleep:1500
	shot 1-preview
	before=$(proc_wakeups)
	sleep 15
	echo "    wake-ups in 15 seconds with the preview up: $(($(proc_wakeups) - before))"
}

scenario_preview_toggle() {
	drive home move:900,1045 sleep:1500
	ext_set hover-zoom false
	ext_set show-apps-preview false
	sleep 2
	ext_set show-apps-preview true
	sleep 2
	drive move:0,-400 sleep:500 move:0,400 sleep:1500 move:120,0 sleep:1500 move:0,-400 sleep:1000
}

# 6000 files in 60 folders. Four names in ten have no ending that tells the type, so only
# reading the file would tell it. Every name starts with "zz", which the scenario types
# and which no app is called.
settings_start_search() {
	MONITOR_COUNT=2
	COUNT_FROM_START=1
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	local folder file dir
	local endings=(.txt .pdf .png .md "" "" .odt .jpg .dat .log)
	for folder in {1..60}; do
		dir="${HOME}/perf-files/area$((folder % 6))/project${folder}"
		mkdir -p "${dir}"
		for file in {1..100}; do
			printf 'plain words in a file\n' >"${dir}/zz-notes${file}${endings[file % 10]}"
		done
	done
}

# Walks of the home folder and the entries they collected, since the shell started.
index_counts() {
	perf_request snapshot | jq -r '.counters | "walks \(.["startmenu.index.runs"] // 0), entries collected \(.["startmenu.index.files"] // 0), detail lookups \(.["startmenu.details.lookups"] // 0)"'
}

scenario_start_search() {
	sleep 3
	echo "    after login, menu never opened: $(index_counts)"
	drive home move:1064,1040 sleep:400
	# Each pause keeps the driver's devices until the busy shell has heard of them; see the README.
	drive click:left sleep:300
	sleep 2
	echo "    menu open, nothing typed: $(index_counts)"
	drive key:z key:z sleep:300
	sleep 3
	shot 1-results
	echo "    \"zz\" typed: $(index_counts)"
	drive key:Escape sleep:300
	sleep 1
}

settings_peek() {
	gsettings set org.gnome.shell favorite-apps "[]"
	ext_set show-trash false
}

# The window is the only app, so its icon is the first one on the dock.
scenario_peek() {
	local count
	open_window "perf a"
	sleep 2
	for ((count = 0; count < 3; count++)); do
		drive home move:925,1045 sleep:1500 move:0,-200 sleep:1500
		shot "${count}-shown"
		drive move:0,-600 sleep:1500
	done
	shot left
	close_windows
	sleep 1
}

# Alt+F8 starts a keyboard move of the focused window; the arrows then move it 10 pixels each.
scenario_window_move() {
	local number step down=() up=()
	for ((number = 1; number <= 12; number++)); do
		open_window "perf ${number}"
		# One at a time, so that the same window is on top in every run.
		sleep 0.5
	done
	sleep 1
	for ((step = 0; step < 40; step++)); do
		down+=(key:Down sleep:20)
		up+=(key:Up sleep:20)
	done
	drive home key:Alt_L+F8 sleep:300 "${down[@]}" sleep:600
	shot 1-over-the-dock
	drive "${up[@]}" key:Return sleep:600
	shot 2-back
	close_windows
	sleep 1
}

settings_notifications() {
	gsettings set org.gnome.shell favorite-apps "['${COUNTING_APP}', '${NOTIFYING_APP}']"
}

# 26 updates, one every 300 ms. The counts disappear with their sender, so it is stopped last.
scenario_notifications() {
	drive home
	gjs -m "${HERE}/notifier.js" "${COUNTING_APP}" "${NOTIFYING_APP}" &
	local notifier=$!
	sleep 6
	shot 1-counts
	sleep 4
	shot 2-notified
	kill "${notifier}" 2>/dev/null || true
	wait "${notifier}" 2>/dev/null || true
	sleep 1
}

settings_fullscreen_bypass() {
	MONITOR_COUNT=2
}

# How many docks are stopping the compositor from showing a fullscreen window directly.
bypass_blocks() {
	perf_request snapshot | jq '.gauges["unredirect.blocks"].current // 0'
}

scenario_fullscreen_bypass() {
	drive home
	open_window "perf fullscreen" fullscreen
	sleep 3
	shot 1-fullscreen-at-rest
	echo "    docks blocking the bypass, fullscreen window at rest: $(bypass_blocks)"
	# Rest the pointer on the bottom edge of the fullscreen monitor, where its dock would come up.
	drive move:960,2000 sleep:2000
	shot 2-pointer-on-fullscreen-edge
	echo "    docks blocking the bypass, pointer on that monitor's dock edge: $(bypass_blocks)"
	# A maximized window on the second monitor, which has no top bar, then its dock called up over it.
	drive move:1920,-600 sleep:500
	open_window "perf maximized" maximized
	sleep 3
	shot 3-maximized-on-second-monitor
	echo "    docks blocking the bypass, maximized window on the second monitor: $(bypass_blocks)"
	drive move:0,2000 sleep:2000
	shot 4-pointer-on-second-edge
	echo "    docks blocking the bypass, pointer on the second monitor's dock edge: $(bypass_blocks)"
	drive move:0,-600 sleep:2000
}

settings_app_drop() {
	WITH_PROBE=1
	ext_set hover-zoom true
}

# drop_app <label>: opens the app grid, drags the first app that is not on the dock to the
# middle of the dock and lets it go there. The probe finds the app, so the scenario does not
# depend on which apps this machine has, and watches the dock's background from before the
# drag until three seconds after the drop.
drop_app() {
	local from x y result
	probe_request show-apps
	sleep 2
	from=$(probe_value grid-app '"\(.x) \(.y)"')
	read -r x y <<<"${from}"
	probe_request watch-dock
	drive home "move:${x},${y}" sleep:500 press:left sleep:300 \
		"sweep:$((DROP_X - x)),$((DROP_Y - y)),60,15" sleep:600 release:left sleep:3000
	result=$(probe_value "drop-result $1" '"shrank and grew back by \(.dip) px, largest move between two frames \(.jump) px, over \(.frames) frames"')
	echo "    background after the drop, $1: ${result}"
	shot "dropped-$1"
	drive key:Escape sleep:800 key:Escape sleep:1200
}

# The middle of the dock on the bottom edge of the 1920x1080 monitor.
DROP_X=960
DROP_Y=1040

scenario_app_drop() {
	drop_app zoom
	ext_set hover-zoom false
	sleep 1
	drop_app plain
}

settings_middle_click() {
	WITH_PROBE=1
	stand_in_apps 3
}

scenario_middle_click() {
	local x y
	ext_set new-window-action ctrl-click
	gtk-launch tare-app-1.desktop >/dev/null 2>&1 &
	gtk-launch tare-app-2.desktop >/dev/null 2>&1 &
	sleep 3.5
	expect "two apps run" "2" "$(state '.windows | length')"
	read -r x y <<<"$(icon 1)"
	drive home "move:${x},${y}" sleep:400 click:middle sleep:1200
	expect "switched off: a middle click closes nothing" "2" "$(state '.windows | length')"
	ext_set middle-click-close true
	drive home "move:${x},${y}" sleep:400 click:middle sleep:1500
	expect "switched on: it closes that app" "Stand-in 2" "$(state '.windows | map(.title) | join(" ")')"
	drive home "move:${x},${y}" sleep:400 click:middle sleep:1500
	expect "an app that does not run stays closed" "Stand-in 2" "$(state '.windows | map(.title) | join(" ")')"
	drive move:0,-400 sleep:600
	read -r x y <<<"$(icon 2)"
	ext_set new-window-action middle-click
	drive home "move:${x},${y}" sleep:400 click:middle sleep:2000
	expect "set to open windows, it still does that" "Stand-in 2 Stand-in 2" "$(state '.windows | map(.title) | join(" ")')"
}

settings_blur_follows() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set blur-enabled true
}

# blur_place <label>: whether the blur is where the dock's background is.
blur_place() {
	expect "$1: the blur is behind the whole dock and nothing else" \
		"$(state '.background | "\(.x),\(.y) \(.width)x\(.height)"')" "$(state '.blur | "\(.x),\(.y) \(.width)x\(.height)"')"
}

scenario_blur_follows() {
	local zoom count width
	for zoom in false true; do
		ext_set hover-zoom "${zoom}"
		sleep 1
		width=$(state .background.width)
		blur_place "zoom ${zoom}, at rest"
		for count in 1 2 3; do
			open_window "perf a"
			sleep 1.8
			expect "zoom ${zoom}, window ${count}: the dock got wider" "true" "$([ "$(state .background.width)" -gt "${width}" ] && echo true)"
			blur_place "zoom ${zoom}, window ${count} open"
			close_windows
			sleep 1.2
			expect "zoom ${zoom}, window ${count}: the dock is as it was" "${width}" "$(state .background.width)"
			blur_place "zoom ${zoom}, window ${count} closed"
		done
	done
	shot closed
}

settings_drop_modules() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set show-home true
	ext_set show-downloads true
	ext_set show-trash true
}

# room_made <film> <from> <to>: the most room between two neighbours, of the icons with these numbers, right
# before the drop. Icons are 52 px apart, up to 82 while they are zoomed.
# shellcheck disable=SC2016
room_made() {
	filmed "$1" '[.frames[].state | select(.dock.isDragging)] | last | .icons[('"$2"' - 1):'"$3"'] | map(.cx)
		| [range(1; length) as $i | .[$i] - .[$i - 1]] | max'
}

# The dock has 3 apps, then the folders and the Trash.
scenario_drop_modules() {
	local from x y x2 y2 label zoom order
	order=$(state '[.icons[].id][3:6] | join(" ")')
	for zoom in false true; do
		label="zoom-${zoom}"
		ext_set hover-zoom "${zoom}"
		gsettings set org.gnome.shell favorite-apps "['tare-app-1.desktop', 'tare-app-2.desktop', 'tare-app-3.desktop']"
		probe_request show-apps
		sleep 2
		from=$(probe_value grid-app '"\(.x) \(.y)"')
		read -r x y <<<"${from}"
		read -r x2 y2 <<<"$(place '.icons[5]')"
		film "${label}" 560,840 800x240 50
		drive home "move:${x},${y}" sleep:500 press:left sleep:300 \
			"sweep:$((x2 - x)),$((y2 - y)),40,12" sleep:900 release:left sleep:1500
		film_stop
		expect "${label}: room is made behind the apps" "true" "$([ "$(room_made "${label}" 3 4)" -gt 100 ] && echo true)"
		expect "${label}: none is made among the folders" "true" "$([ "$(room_made "${label}" 4 7)" -lt 100 ] && echo true)"
		expect "${label}: dropped behind the apps" "1 2 3" "$(short '[.icons[].id][0:3]')"
		expect "${label}: the folders are behind it" "${order}" "$(state '[.icons[].id][4:7] | join(" ")')"
		shot "${label}"
		drive key:Escape sleep:600 key:Escape sleep:900
	done

	drive move:0,-500 sleep:600
	read -r x y <<<"$(icon 1)"
	read -r x2 y2 <<<"$(place '.icons[6]')"
	film inside 560,840 800x240 50
	drive home "move:${x},${y}" sleep:600 press:left sleep:300 sweep:0,-12,3,20 sleep:200 \
		"sweep:$((x2 - x)),$((y2 - y + 12)),30,15" sleep:900 release:left sleep:1500 home sleep:600
	film_stop
	expect "an icon dragged over the folders stays among the apps" "${order}" \
		"$(filmed inside '[.frames[].state | select(.dock.isDragging)] | last | [.icons[].id][4:7] | join(" ")')"
	expect "let go there: the last app" "tare-app-1.desktop" "$(state '.icons[3].id')"
	shot inside
}

settings_tools_check() {
	WITH_PROBE=1
	stand_in_apps 4
	WITH_BYSTANDER=1
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set start-menu true
}

# Uses every tool once and checks what comes back, so a scenario that fails can be trusted to
# have found something in the dock and not in the tools.
scenario_tools_check() {
	local first second x y x2 y2
	first=$(state '.icons[0].id')
	second=$(state '.icons[1].id')
	expect "the state lists the pinned apps" "true" "$(state '(.favorites | length > 1) and (.favorites - [.icons[].id] == [])')"

	# The film runs in the shell, so it goes on while the driver holds the button.
	read -r x y <<<"$(state '.icons[0] | "\(.cx) \(.cy)"')"
	read -r x2 y2 <<<"$(state '.icons[1] | "\(.cx) \(.cy)"')"
	film ctrl-drag 400,840 1120x240 60
	drive home "move:${x},${y}" sleep:500 press:left sleep:300 "sweep:0,-60,8,15" hold:Control_L \
		"sweep:$((x2 - x)),$((y2 - y + 60)),20,20" sleep:500 release:left sleep:300 free:Control_L sleep:1200
	film_stop
	expect "the film saw the drag" "true" "$(filmed ctrl-drag 'any(.frames[]; .state.dock.isDragging)')"
	expect "a drag with Ctrl makes a folder of the two" "${first} ${second}" \
		"$(state '[.folders[0].apps // [] | .[]] | sort_by(. != "'"${first}"'") | join(" ")')"

	read -r x y <<<"$(state '.icons[] | select(.id | startswith("folder:")) | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1200
	expect "a click opens the folder" "true" "$(state '.open.folder != null')"
	shot 1-folder
	drive key:Escape sleep:600

	read -r x y <<<"$(state '.icons[] | select(.id == "app-grid") | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1800
	expect "the start menu opens" "true" "$(state '.open.start != null')"
	drive "type:12*(3+4)" sleep:1500
	expect "typed text reaches the search" "true" "$(probe_value 'find 84' '.found | length > 0')"
	shot 2-typed
	drive key:Escape sleep:500 key:Escape sleep:800

	read -r x y <<<"$(state '.icons[] | select(.id == "tare-app-3.desktop") | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:2500 home sleep:500
	expect "a stand-in app opens its window" "Stand-in 3" "$(state '.windows | map(.title) | join(" ")')"
	expect "the window belongs to its app" "4" "$(state '[.icons[].id | select(startswith("tare-app") or startswith("folder:"))] | length + 1')"

	probe_request "applet add stand-in right CPU"
	sleep 2
	expect "a stand-in icon is shown" "true" "$(state '.applets["stand-in"].isShown')"
	probe_request "applet text stand-in CPU at 100 per cent"
	sleep 1
	shot 3-applet
	read -r x y <<<"$(state '.trayArrow | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:600 click:left sleep:1500
	expect "the tray opens" "true" "$(state '.open.tray != null')"
	shot 4-tray
	drive "move:0,-500" sleep:200 click:left sleep:800

	film bystander-off 400,960 1120x120 40
	gsettings set org.gnome.shell enabled-extensions "['${UUID}', '${PROBE_UUID}']"
	sleep 2
	# GNOME switched the probe off and on as well, and the film ended with it.
	expect "the dock is back after another extension went" "true" "$(state '.dock.opacity == 255')"
}

settings_second_dock() {
	WITH_PROBE=1
	MONITOR_COUNT=2
	stand_in_apps 3
	ext_set show-on-all-monitors true
	# Slow, so that the film has more than a few pictures of it.
	ext_set window-effect-speed 1500
}

# Both monitors are as large, so the docks have their icons in the same places.
scenario_second_dock() {
	local x y monitor left
	for monitor in first second; do
		left=0
		[ "${monitor}" = first ] || left=1920
		read -r x y <<<"$(icon 1)"
		film "${monitor}" "$((left + 700)),900" 500x180 30
		drive home "move:$((x + left)),${y}" sleep:600 click:left sleep:100 move:0,-400 sleep:3000
		film_stop
		expect "${monitor} dock: the window opens on its monitor" "true" "$(state '.windows[0].x >= '"${left}"' and .windows[0].x < '"$((left + 1920))")"
		expect "${monitor} dock: it comes out of the icon" "true" "$(filmed "${monitor}" '[.frames[].state.windows[]?.progress[]] | length > 2')"
		expect "${monitor} dock: GNOME's own animation is not played as well" "true" \
			"$(filmed "${monitor}" '[.frames[].state.windows[]? | select(.isShown) | .scale] | all(. == 1)')"
		shot "${monitor}"
		drive key:Alt_L+F4 sleep:1500
		expect "${monitor} dock: closed again" "0" "$(state '.windows | length')"
	done
}

settings_drag_cancel() {
	WITH_PROBE=1
	stand_in_apps 4
}

# cancel_drag <label> <dx> <dy>: drags the first icon that far, presses Escape, lets it go, and
# checks that the dock and the favourites are as they were and that no app was started.
cancel_drag() {
	local x y icons favorites
	icons=$(state '[.icons[].id] | join(" ")')
	favorites=$(state '.favorites | join(" ")')
	read -r x y <<<"$(state '.icons[0] | "\(.cx) \(.cy)"')"
	# Slowed down, so that the film gets enough of what comes after Escape.
	probe_request "slow 3"
	film "$1" 560,540 800x540 60
	drive home "move:${x},${y}" sleep:600 press:left sleep:300 "sweep:$2,$3,40,15" sleep:400 \
		key:Escape sleep:500 release:left sleep:1500
	film_stop
	probe_request "slow 1"
	expect "$1: the drag began" "true" "$(filmed "$1" 'any(.frames[]; .state.dock.isDragging)')"
	expect "$1: a copy of the icon followed the pointer" "true" "$(filmed "$1" 'any(.frames[].state; .dock.isDragging and .dragCopies > 0)')"
	expect "$1: the copy is gone with the drag" "false" "$(filmed "$1" 'any(.frames[].state; (.dock.isDragging | not) and .dragCopies > 0)')"
	expect "$1: apps started" "0" "$(state '.windows | length')"
	expect "$1: the icons on the dock" "${icons}" "$(state '[.icons[].id] | join(" ")')"
	expect "$1: GNOME's favourites" "${favorites}" "$(state '.favorites | join(" ")')"
	shot "$1"
}

# Along the dock comes after off the dock: an app started by letting go there would cover the dock.
scenario_drag_cancel() {
	local x y
	cancel_drag off-the-dock 0 -450
	cancel_drag along-the-dock 130 0
	# Letting go after Escape is no click, but the one after that is.
	drive home sleep:800
	read -r x y <<<"$(icon 2)"
	drive home "move:${x},${y}" sleep:600 click:left sleep:2500
	expect "the next click starts its app" "Stand-in 2" "$(state '.windows | map(.title) | join(" ")')"
}

# drag_icon <from-x> <from-y> <to-x> <to-y> [last step...]: drags with the left button, slowly
# enough for every icon on the way to make room. It lets go, unless there are other last steps,
# and takes the pointer away, which would zoom the icons and move the ones a scenario reads next.
drag_icon() {
	local x="$1" y="$2" dx=$(($3 - $1)) dy=$(($4 - $2))
	shift 4
	[ $# -gt 0 ] || set -- release:left sleep:1500
	drive home "move:${x},${y}" sleep:600 press:left sleep:300 "sweep:${dx},${dy},50,15" sleep:400 "$@" home sleep:600
}

# place <jq filter>: the middle of the thing the filter picks from the state, as "x y".
place() {
	local found
	found=$(state "$1"' | "\(.cx) \(.cy)"')
	[ -n "${found}" ] || die "nothing on the screen fits $1"
	echo "${found}"
}

# icon <number>: the middle of the icon of that stand-in app on the dock, as "x y".
icon() {
	place '.icons[] | select(.id == "tare-app-'"$1"'.desktop")'
}

# in_folder <number>: the same for an app in the dock folder that is open.
in_folder() {
	place '.folderIcons[] | select(.id == "tare-app-'"$1"'.desktop")'
}

# short <jq filter>: a list of apps from the state without the part every name has: "1 gone 2".
short() {
	state "$1"' | map(sub("^tare-(app-)?"; "") | sub("[.]desktop$"; "")) | join(" ")'
}

on_dock() {
	short '[.icons[].id | select(startswith("tare-") or startswith("folder:"))]'
}

settings_drag_fast() {
	WITH_PROBE=1
	stand_in_apps 5
	ext_set show-grid-button false
}

# fast_drag <label>: flings the first icon onto the last one in 40 ms and lets it go at once,
# then drags it back the same way but holds it there.
fast_drag() {
	local x y x2 y2
	read -r x y <<<"$(icon 1)"
	read -r x2 y2 <<<"$(icon 5)"
	film "$1" 560,840 800x240 40
	drive home "move:${x},${y}" sleep:600 press:left sleep:300 sweep:0,-12,3,20 sleep:300 \
		"sweep:$((x2 - x)),$((y2 - y + 12)),5,8" release:left sleep:1500 home sleep:600
	film_stop
	expect "$1: the drag began" "true" "$(filmed "$1" 'any(.frames[]; .state.dock.isDragging)')"
	expect "$1: let go at once, it is where the pointer was" "2 3 4 5 1" "$(on_dock)"
	shot "$1-1-let-go"
	read -r x y <<<"$(icon 1)"
	read -r x2 y2 <<<"$(icon 2)"
	film "$1-held" 560,840 800x240 40
	drive home "move:${x},${y}" sleep:600 press:left sleep:300 sweep:0,-12,3,20 sleep:300 \
		"sweep:$((x2 - x)),$((y2 - y + 12)),5,8" sleep:900 release:left sleep:1500 home sleep:600
	film_stop
	expect "$1: held still, it goes there before it is let go" "tare-app-1.desktop" \
		"$(filmed "$1-held" '[.frames[].state | select(.dock.isDragging)] | last | [.icons[].id | select(startswith("tare-"))] | first')"
	expect "$1: held still and let go" "1 2 3 4 5" "$(on_dock)"
	shot "$1-2-held"
}

scenario_drag_fast() {
	ext_set hover-zoom false
	sleep 1
	fast_drag plain
	ext_set hover-zoom true
	sleep 1
	fast_drag zoom
}

STAND_IN_FOLDER='{"id":"stand-ins","name":"Stand-ins","icon":"folder","apps":["tare-app-1.desktop","tare-gone.desktop","tare-app-2.desktop","tare-app-3.desktop"]}'

settings_folder_cancel() {
	settings_folder_drag
}

settings_folder_drag() {
	WITH_PROBE=1
	stand_in_apps 5
	ext_set app-folders "[${STAND_IN_FOLDER}]"
	gsettings set org.gnome.shell favorite-apps \
		"['tare-app-4.desktop', 'tare-app-5.desktop', 'tare-app-1.desktop', 'tare-gone.desktop', 'tare-app-2.desktop', 'tare-app-3.desktop']"
}

open_folder() {
	local x y
	read -r x y <<<"$(place '.icons[] | select(.id | startswith("folder:"))')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1200
}

# check_folder <label> <apps in the folder> <icons on the dock> <favourites>
check_folder() {
	expect "$1: apps started" "0" "$(state '.windows | length')"
	expect "$1: apps in the folder" "$2" "$(short '.folders[0].apps // []')"
	expect "$1: icons on the dock" "$3" "$(on_dock)"
	expect "$1: GNOME's favourites" "$4" "$(short .savedFavorites)"
	shot "$1"
}

scenario_folder_cancel() {
	local x y x2 y2 apps="1 gone 2 3" icons="4 5 folder:stand-ins" favorites="4 5 1 gone 2 3"
	# A copy of the dragged icon while the icon itself is back.
	local late_copy='any(.frames[].state; (.folderIcons | length > 0 and all(.opacity == 255)) and .dragCopies > 0)'
	open_folder
	read -r x y <<<"$(in_folder 1)"
	read -r x2 y2 <<<"$(in_folder 3)"
	film inside 560,440 800x640 60
	drag_icon "${x}" "${y}" "${x2}" "${y2}" key:Escape sleep:500 release:left sleep:1500
	film_stop
	expect "inside: the drag began" "true" \
		"$(filmed inside 'any(.frames[].state.folderIcons[]; .id == "tare-app-1.desktop" and .opacity == 0)')"
	expect "inside: the copy is gone with the drag" "false" "$(filmed inside "${late_copy}")"
	check_folder inside "${apps}" "${icons}" "${favorites}"
	expect "inside: the folder is still open" "1 2 3" "$(short '[.folderIcons[].id]')"

	[ "$(state '.open.folder != null')" = "true" ] || open_folder
	read -r x y <<<"$(in_folder 1)"
	film outside 560,240 800x840 60
	drag_icon "${x}" "${y}" "$((x - 100))" "$((y - 500))" key:Escape sleep:500 release:left sleep:1500
	film_stop
	expect "outside: the drag began" "true" \
		"$(filmed outside 'any(.frames[].state.folderIcons[]; .id == "tare-app-1.desktop" and .opacity == 0)')"
	expect "outside: the copy is gone with the drag" "false" "$(filmed outside "${late_copy}")"
	check_folder outside "${apps}" "${icons}" "${favorites}"

	drive key:Escape sleep:600
	read -r x y <<<"$(place '.icons[] | select(.id | startswith("folder:"))')"
	film folder-itself 560,440 800x640 60
	drag_icon "${x}" "${y}" "${x}" "$((y - 500))" key:Escape sleep:500 release:left sleep:1500
	film_stop
	expect "folder-itself: the drag began" "true" "$(filmed folder-itself 'any(.frames[]; .state.dock.isDragging)')"
	check_folder folder-itself "${apps}" "${icons}" "${favorites}"
	expect "folder-itself: the folder stays closed" "null" "$(state .open.folder)"
}

settings_folder_use() {
	settings_folder_drag
}

scenario_folder_use() {
	local x y x2 y2
	open_folder
	read -r x y <<<"$(in_folder 1)"
	read -r x2 y2 <<<"$(in_folder 2)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	read -r x y <<<"$(in_folder 3)"
	drive home "move:${x},${y}" sleep:600
	expect "an icon still lights up after one was moved" "true" "$(state '.folderIcons[] | select(.id == "tare-app-3.desktop") | .isLit')"

	open_window "Stand-in 3" --app=tare-app-3
	sleep 2
	expect "the folder is still open" "true" "$(state '.open.folder != null')"
	expect "an app that starts gets its dot" "1" "$(state '.folderIcons[] | select(.id == "tare-app-3.desktop") | .dots')"
	close_windows
	sleep 1.5
	expect "an app that quits loses its dot" "0" "$(state '.folderIcons[] | select(.id == "tare-app-3.desktop") | .dots')"

	read -r x y <<<"$(icon 5)"
	read -r x2 y2 <<<"$(in_folder 1)"
	probe_request "slow 4" >/dev/null
	film into 560,440 800x640 20
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	film_stop
	probe_request "slow 1" >/dev/null
	expect "dragged from the dock into the open folder" "gone 2 1 3 5" "$(short '.folders[0].apps')"
	expect "its icon does not come back to the dock for a moment" "false" \
		"$(filmed into 'any(.frames[].state | select(any(.folders[0].apps[]; . == "tare-app-5.desktop")) | (.icons + .leavingIcons)[]; .id == "tare-app-5.desktop" and .opacity > 0)')"

	[ "$(state '.open.folder != null')" = "true" ] || open_folder
	read -r x y <<<"$(in_folder 2)"
	read -r x2 y2 <<<"$(icon 4)"
	drag_icon "${x}" "${y}" "$((x2 - 20))" "${y2}"
	expect "dropped on the dock, an app lands there" "2 4 folder:stand-ins" "$(on_dock)"
	expect "and has left the folder" "gone 1 3 5" "$(short '.folders[0].apps')"
	shot 1-on-the-dock

	[ "$(state '.open.folder != null')" = "true" ] || open_folder
	read -r x y <<<"$(icon 4)"
	drive home "move:${x},${y}" sleep:500 click:left sleep:3000
	expect "a click on another app closes the folder" "null" "$(state .open.folder)"
	expect "and starts that app" "Stand-in 4" "$(state '.windows | map(.title) | join(" ")')"
}

settings_folder_pair() {
	settings_folder_drag
	ext_set app-folders "[${STAND_IN_FOLDER/\"tare-gone.desktop\",\"tare-app-2.desktop\",/}]"
}

scenario_folder_pair() {
	local x y x2 y2
	open_folder
	expect "the folder has two apps" "1 3" "$(short '[.folderIcons[].id]')"
	read -r x y <<<"$(in_folder 3)"
	read -r x2 y2 <<<"$(icon 4)"
	drag_icon "${x}" "${y}" "$((x2 - 20))" "${y2}"
	expect "the app lands where it was dropped, the other one in place of the folder" "3 4 5 2 1" "$(on_dock)"
	expect "the folder is gone" "0 null" "$(state '"\(.folders | length) \(.open.folder)"')"
}

settings_folder_style() {
	settings_folder_drag
	ext_set app-folders "[${STAND_IN_FOLDER/\"icon\"/\"plateOpacity\":51,\"plateColor\":\"#ff0000\",\"icon\"}]"
}

# click_folder <name>: what has that name in the folder that is open.
click_folder() {
	local x y
	read -r x y <<<"$(probe_value "find $1" '.found | last | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:400 click:left sleep:"${2:-800}"
}

# saved_opacity: how solid the plate of the folder is by what is saved, or null when it has the usual look.
saved_opacity() {
	gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" app-folders | sed "s/^'//; s/'$//" | jq '.[0].plateOpacity'
}

scenario_folder_style() {
	local x y
	open_folder
	expect "the slider has the saved value" "0.2" "$(state '.folderSliders[0].value')"
	click_folder 'Reset style'
	expect "reset: nothing of the old look is saved" "null" "$(saved_opacity)"
	expect "reset: the slider goes back" "true" "$(state '.folderSliders[0].value != 0.2')"
	click_folder 'Background color'
	shot 1-reset
	# The folder fades out for almost as long as the slider waits to save. Without animations it goes at once.
	gsettings set org.gnome.desktop.interface enable-animations false
	read -r x y <<<"$(state '.folderSliders[0].place | "\(.x + 20) \(.cy)"')"
	drive home "move:${x},${y}" sleep:400 click:left key:Escape sleep:1000
	expect "the folder is closed" "null" "$(state .open.folder)"
	expect "a slider moved right before that is saved" "true" "$([ "$(saved_opacity)" = null ] && echo false || echo true)"
}

settings_folder_large() {
	local i ids=""
	WITH_PROBE=1
	stand_in_apps 60
	for ((i = 1; i <= 60; i++)); do
		ids="${ids:+${ids},}\"tare-app-${i}.desktop\""
	done
	ext_set icon-size 90
	ext_set app-folders '[{"id":"crowd","name":"Crowd","icon":"folder","apps":['"${ids}"']}]'
}

scenario_folder_large() {
	local x y
	open_folder
	shot 1-open
	expect "the folder stays below the top bar" "true" "$(state '.open.folder.y >= .workArea.y')"
	expect "the folder stands above the dock" "true" "$(state '(.open.folder.y + .open.folder.height) <= .background.y')"
	read -r x y <<<"$(state '.open.folder | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:400 scroll:30 sleep:800
	shot 2-end
	read -r x y <<<"$(in_folder 60)"
	drive home "move:${x},${y}" sleep:400 click:left sleep:3000
	expect "the last app can be reached and started" "Stand-in 60" "$(state '.windows | map(.title) | join(" ")')"
}

scenario_folder_drag() {
	local x y x2 y2
	open_folder
	expect "the folder shows its installed apps" "1 2 3" "$(short '[.folderIcons[].id]')"
	read -r x y <<<"$(in_folder 1)"
	read -r x2 y2 <<<"$(in_folder 3)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	check_folder moved-inside "gone 2 3 1" "4 5 folder:stand-ins" "4 5 gone 2 3 1"
	expect "moved-inside: what the folder shows" "2 3 1" "$(short '[.folderIcons[].id]')"

	[ "$(state '.open.folder != null')" = "true" ] || open_folder
	read -r x y <<<"$(in_folder 2)"
	probe_request "slow 4" >/dev/null
	film taken-out 560,840 800x240 30
	drag_icon "${x}" "${y}" "$((x - 100))" "$((y - 500))"
	film_stop
	probe_request "slow 1" >/dev/null
	check_folder taken-out "gone 3 1" "4 5 folder:stand-ins 2" "4 5 2 gone 3 1"
	# Each icon on its way from the place it had to its new one.
	expect "taken-out: the icons slide to make room" "true" \
		"$(filmed taken-out '[.frames[].state.icons[] | select(.id == "tare-app-4.desktop") | .x] | unique | length > 4')"
	drive key:Escape sleep:600

	# Off the dock and let go there, the folder goes and its apps take its place.
	read -r x y <<<"$(place '.icons[] | select(.id | startswith("folder:"))')"
	drag_icon "${x}" "${y}" "${x}" "$((y - 500))"
	check_folder folder-removed "" "4 5 3 1 2" "4 5 gone 3 1 2"
}

settings_missing_apps() {
	WITH_PROBE=1
	stand_in_apps 5
	gsettings set org.gnome.shell favorite-apps \
		"['tare-app-1.desktop', 'tare-gone.desktop', 'tare-app-2.desktop', 'tare-app-3.desktop', 'tare-app-4.desktop']"
}

scenario_missing_apps() {
	local x y x2 y2 _
	expect "the missing app is not on the dock" "1 2 3 4" "$(on_dock)"
	read -r x y <<<"$(icon 1)"
	read -r x2 y2 <<<"$(icon 2)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "moved: icons on the dock" "2 1 3 4" "$(on_dock)"
	expect "moved: GNOME's favourites" "gone 2 1 3 4" "$(short .savedFavorites)"

	read -r x y <<<"$(icon 4)"
	drag_icon "${x}" "${y}" "${x}" "$((y - 450))"
	expect "unpinned: icons on the dock" "2 1 3" "$(on_dock)"
	expect "unpinned: GNOME's favourites" "gone 2 1 3" "$(short .savedFavorites)"

	gtk-launch tare-app-5.desktop >/dev/null 2>&1 &
	sleep 3
	expect "the app to pin runs" "Stand-in 5" "$(state '.windows | map(.title) | join(" ")')"
	read -r x y <<<"$(icon 5)"
	read -r x2 y2 <<<"$(icon 1)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "pinned: icons on the dock" "2 5 1 3" "$(on_dock)"
	expect "pinned: GNOME's favourites" "gone 2 5 1 3" "$(short .savedFavorites)"
	shot 1-pinned

	sed 's/Stand-in 4/Back again/' "${XDG_DATA_HOME}/applications/tare-app-4.desktop" \
		>"${XDG_DATA_HOME}/applications/tare-gone.desktop"
	# GNOME looks for new apps only every few seconds.
	for _ in {1..20}; do
		[ "$(state '.favorites | index("tare-gone.desktop") != null')" != "true" ] || break
		sleep 0.5
	done
	sleep 1
	expect "installed again: icons on the dock" "gone 2 5 1 3" "$(on_dock)"
	shot 2-back
}

settings_own_apps() {
	settings_missing_apps
	ext_set independent-dock true
	mkdir -p "${XDG_CONFIG_HOME}/${UUID}"
	echo '{"apps":["tare-app-4.desktop","tare-gone.desktop","tare-app-3.desktop","tare-app-2.desktop"],"order":[],"folders":[]}' \
		>"${XDG_CONFIG_HOME}/${UUID}/dhruva-dock-items.json"
}

own_apps() {
	jq -r '.apps | map(sub("^tare-(app-)?"; "") | sub("[.]desktop$"; "")) | join(" ")' \
		"${XDG_CONFIG_HOME}/${UUID}/dhruva-dock-items.json"
}

scenario_own_apps() {
	local x y x2 y2
	expect "the dock shows its own apps" "4 3 2" "$(on_dock)"
	read -r x y <<<"$(icon 4)"
	read -r x2 y2 <<<"$(icon 3)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "moved: icons on the dock" "3 4 2" "$(on_dock)"
	expect "moved: the dock's own list" "gone 3 4 2" "$(own_apps)"
	read -r x y <<<"$(icon 2)"
	drag_icon "${x}" "${y}" "${x}" "$((y - 450))"
	expect "unpinned: icons on the dock" "3 4" "$(on_dock)"
	expect "unpinned: the dock's own list" "gone 3 4" "$(own_apps)"
	favorites 4 3 2 1
	expect "GNOME's favourites changed: icons on the dock" "3 4" "$(on_dock)"
	expect "GNOME's favourites are left alone" "4 3 2 1" "$(short .savedFavorites)"
}

SAVED_ORDER='["tare-app-1.desktop","folder:stand-ins","tare-app-2.desktop","tare-app-3.desktop"]'

settings_order_kept() {
	WITH_PROBE=1
	stand_in_apps 5
	# The dock gives a folder with this old icon name another one as it starts, and saves it.
	ext_set app-folders '[{"id":"stand-ins","name":"Stand-ins","icon":"folder-symbolic","apps":["tare-app-4.desktop","tare-app-5.desktop"]}]'
	mkdir -p "${XDG_CONFIG_HOME}/${UUID}"
	echo "${SAVED_ORDER}" >"${XDG_CONFIG_HOME}/${UUID}/dhruva-dock-order.json"
}

order_file() {
	jq -r 'map(sub("^tare-app-"; "") | sub("[.]desktop$"; "")) | join(" ")' "${XDG_CONFIG_HOME}/${UUID}/dhruva-dock-order.json"
}

# restart_dock: switches every extension off and on again, as GNOME does when the screen is locked.
restart_dock() {
	local enabled
	enabled=$(gsettings get org.gnome.shell enabled-extensions)
	gsettings set org.gnome.shell enabled-extensions "[]"
	sleep 2
	gsettings set org.gnome.shell enabled-extensions "${enabled}"
	sleep 4
}

scenario_order_kept() {
	local n
	expect "at the start: on the dock" "1 folder:stand-ins 2 3" "$(on_dock)"
	expect "at the start: saved" "1 folder:stand-ins 2 3" "$(order_file)"
	for n in 1 2 3; do
		ext_set app-folders '[{"id":"stand-ins","name":"Stand-ins","icon":"folder-symbolic","apps":["tare-app-4.desktop","tare-app-5.desktop"]}]'
		restart_dock
		expect "switched on again, ${n}: on the dock" "1 folder:stand-ins 2 3" "$(on_dock)"
		expect "switched on again, ${n}: saved" "1 folder:stand-ins 2 3" "$(order_file)"
	done
	shot 1-again
	ext_set independent-dock true
	ext_set independent-dock false
	sleep 2
	expect "a list of its own on and off: on the dock" "1 folder:stand-ins 2 3" "$(on_dock)"
	expect "a list of its own on and off: saved" "1 folder:stand-ins 2 3" "$(order_file)"

	gsettings set org.gnome.shell enabled-extensions "[]"
	sleep 1
	echo '["tare-app-1.desktop",' >"${XDG_CONFIG_HOME}/${UUID}/dhruva-dock-order.json"
	gsettings set org.gnome.shell enabled-extensions "${ENABLED_EXTENSIONS}"
	sleep 4
	expect "a file that cannot be read: on the dock" "1 2 3 folder:stand-ins" "$(on_dock)"
}

settings_favorites_outside() {
	WITH_PROBE=1
	stand_in_apps 5
	ext_set app-folders '[{"id":"stand-ins","name":"Stand-ins","icon":"folder","apps":["tare-app-4.desktop","tare-app-5.desktop"]}]'
}

# favorites <number...>: sets GNOME's list, as its own dash or another program does.
favorites() {
	local id ids=""
	for id in "$@"; do
		ids="${ids:+${ids}, }'tare-app-${id}.desktop'"
	done
	gsettings set org.gnome.shell favorite-apps "[${ids}]"
	sleep 1.5
}

scenario_favorites_outside() {
	local x y x2 y2 warnings
	expect "at the start" "1 2 3 folder:stand-ins" "$(on_dock)"
	read -r x y <<<"$(place '.icons[] | select(.id | startswith("folder:"))')"
	read -r x2 y2 <<<"$(icon 2)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "the folder moved" "1 folder:stand-ins 2 3" "$(on_dock)"
	drive move:0,-400 sleep:300

	film reordered 560,840 800x240 40
	favorites 3 1 2 4 5
	film_stop
	expect "reordered: the folder keeps its place" "3 folder:stand-ins 1 2" "$(on_dock)"
	shot 1-reordered
	favorites 3 1 4 5
	expect "unpinned" "3 folder:stand-ins 1" "$(on_dock)"
	favorites 2 3 1 4 5
	expect "pinned in the first place" "2 folder:stand-ins 3 1" "$(on_dock)"
	shot 2-pinned

	read -r x y <<<"$(icon 2)"
	read -r x2 y2 <<<"$(icon 3)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "then moved on the dock: icons" "folder:stand-ins 3 2 1" "$(on_dock)"
	expect "then moved on the dock: GNOME's favourites" "3 2 1 4 5" "$(short .savedFavorites)"

	# Slow, so that the icon still fades out when the dock goes.
	warnings=$(criticals_count)
	probe_request "slow 5"
	gsettings set org.gnome.shell favorite-apps "['tare-app-3.desktop', 'tare-app-4.desktop', 'tare-app-5.desktop']"
	sleep 0.4
	expect "unpinned: the icons fade out" "2" "$(state '.leavingIcons | length')"
	switch_dock off
	sleep 1
	expect "switched off meanwhile: no warnings in the log" "${warnings}" "$(criticals_count)"
	switch_dock on
	sleep 3
}

settings_start_order() {
	WITH_PROBE=1
	stand_in_apps 5
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set start-menu-pinned "['tare-app-1.desktop', 'tare-gone.desktop', 'tare-app-2.desktop', 'tare-app-3.desktop', 'smfolder:stand-ins']"
	ext_set start-menu-folders '[{"id":"stand-ins","name":"Stand-ins","apps":["tare-app-4.desktop","tare-gone.desktop","tare-app-5.desktop","tare-app-3.desktop"]}]'
}

# start_menu <number|name>: the middle of an app or folder in the start menu that is open, as "x y".
start_menu() {
	probe_value "find $1" '.found | map(select(.y < 940)) | last | "\(.cx) \(.cy)"'
}

start_pins() {
	gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" start-menu-pinned | tr -d "[],'" | sed 's/tare-app-//g; s/tare-//g; s/[.]desktop//g'
}

start_folder() {
	gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" start-menu-folders | sed "s/^'//; s/'$//" |
		jq -r '.[0].apps | map(sub("^tare-(app-)?"; "") | sub("[.]desktop$"; "")) | join(" ")'
}

scenario_start_order() {
	local x y x2 y2
	read -r x y <<<"$(place '.icons[] | select(.id == "app-grid")')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1800
	expect "the start menu opens" "true" "$(state '.open.start != null')"
	shot 1-start-menu
	read -r x y <<<"$(start_menu 'Stand-in 1')"
	read -r x2 y2 <<<"$(start_menu 'Stand-in 2')"
	drag_icon "${x}" "${y}" "${x2}" "${y2}" key:Escape sleep:500 release:left sleep:1000
	expect "called off with Escape: the pins" "1 gone 2 3 smfolder:stand-ins" "$(start_pins)"
	expect "called off with Escape: apps started" "0" "$(state '.windows | length')"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "moved: the pins" "gone 2 1 3 smfolder:stand-ins" "$(start_pins)"
	shot 2-moved

	read -r x y <<<"$(start_menu 'Stand-ins')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1500
	shot 3-folder
	read -r x y <<<"$(start_menu 'Stand-in 4')"
	read -r x2 y2 <<<"$(start_menu 'Stand-in 5')"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "moved: the folder" "gone 5 4 3" "$(start_folder)"
	shot 4-folder-moved
}

settings_start_menu_use() {
	local i ids=""
	WITH_PROBE=1
	stand_in_apps 40
	for ((i = 6; i <= 40; i++)); do
		ids="${ids:+${ids},}\"tare-app-${i}.desktop\""
	done
	gsettings set org.gnome.shell favorite-apps "['tare-app-1.desktop', 'tare-app-2.desktop']"
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set start-menu-pinned "['tare-app-1.desktop', 'smfolder:few', 'smfolder:crowd', 'tare-app-2.desktop']"
	ext_set start-menu-folders '[{"id":"few","name":"A few","apps":["tare-app-1.desktop","tare-app-3.desktop","tare-app-4.desktop","tare-app-5.desktop"]},{"id":"crowd","name":"Crowd","apps":['"${ids}"']}]'
	# Files that are found by two letters as well as by three.
	mkdir -p "${HOME}/perf-files"
	for i in {1..30}; do
		printf 'plain words in a file\n' >"${HOME}/perf-files/zzz-notes${i}.txt"
	done
}

# open_start_menu: with the button on the dock.
open_start_menu() {
	local x y
	read -r x y <<<"$(place '.icons[] | select(.id == "app-grid")')"
	drive home "move:${x},${y}" sleep:500 click:left sleep:1800
}

# click_start_menu <number|name>: what has that name in the start menu.
click_start_menu() {
	local x y
	read -r x y <<<"$(start_menu "$1")"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
}

scenario_start_menu_use() {
	local x y x2 y2 menu
	open_start_menu
	menu=$(state '.startMenu.menu | "\(.y) \(.height)"')

	click_start_menu 'A few'
	shot 1-folder
	expect "a folder opens in the middle of the menu" "true" \
		"$(state '.startMenu | (.folder.cx - .menu.cx) | fabs <= 1')"
	drive key:Right sleep:300
	x=$(state '.startMenu.focus.x')
	drive key:Right sleep:300
	expect "the arrows move in the folder" "true" "$([ "$(state '.startMenu.focus.x')" -gt "${x}" ] && echo true || echo false)"

	read -r x y <<<"$(start_menu 'Stand-in 4')"
	read -r x2 y2 <<<"$(state '.startMenu | "\(.folder.cx) \(.folder.y + .folder.height + 40)"')"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "dragged out of the folder: what is in it" "1 3 5" "$(start_folder)"
	expect "dragged out of the folder: the pins" "1 smfolder:few 4 smfolder:crowd 2" "$(start_pins)"
	read -r x y <<<"$(start_menu 'Stand-in 1')"
	drive home "move:${x},${y}" sleep:400 click:right sleep:800
	click_start_menu 'Remove from Folder'
	expect "an app that is pinned too is taken out: the pins" "1 smfolder:few 4 smfolder:crowd 2" "$(start_pins)"
	drive key:Escape sleep:600

	click_start_menu 'Crowd'
	shot 2-crowd
	expect "the menu stays where it is with a large folder" "${menu}" "$(state '.startMenu.menu | "\(.y) \(.height)"')"
	read -r x y <<<"$(state '.startMenu.menu | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:300 scroll:20 sleep:800
	shot 3-crowd-end
	expect "the end of a large folder can be reached" "true" "$([ "$(state '.startMenu.folderScroll')" -gt 100 ] && echo true || echo false)"
	drive key:Escape sleep:600

	drive key:z key:z sleep:3000
	read -r x y <<<"$(state '.startMenu.menu | "\(.cx) \(.cy)"')"
	drive home "move:${x},${y}" sleep:300 scroll:5 sleep:800
	expect "the results scroll" "true" "$([ "$(state '.startMenu.resultsScroll')" -gt 50 ] && echo true || echo false)"
	drive key:z sleep:2000
	expect "other results start at the top" "0" "$(state '.startMenu.resultsScroll')"
	drive key:Down sleep:200 key:Down sleep:300
	expect "the arrows leave the search box" "false" "$(state '.startMenu.isTyping')"
	drive type:zx key:BackSpace sleep:1500
	expect "typing goes on in the search box" "zzzz true" "$(state '.startMenu | "\(.text) \(.isTyping)"')"
	shot 4-typed-on
}

settings_start_recent() {
	WITH_PROBE=1
	stand_in_apps 2
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set start-menu-continue true
	printf 'plain words in a file\n' >"${HOME}/letter.txt"
	recently_used "3 days ago"
}

# recently_used <when>: GNOME's list of recent files, with one file that was opened then.
recently_used() {
	local time
	time=$(date -u -d "$1" +%Y-%m-%dT%H:%M:%SZ)
	printf '<?xml version="1.0" encoding="UTF-8"?>\n<xbel version="1.0">\n<bookmark href="file://%s/letter.txt" added="%s" modified="%s" visited="%s"></bookmark>\n</xbel>\n' \
		"${HOME}" "${time}" "${time}" "${time}" >"${XDG_DATA_HOME}/recently-used.xbel"
}

scenario_start_recent() {
	open_start_menu
	expect "the card has the time of the file" "TXT · 3 days ago" "$(probe_value 'find 3 days ago' '.found[0].text')"
	drive key:Escape sleep:1000
	recently_used "now"
	sleep 1
	open_start_menu
	expect "the same file, saved again" "TXT · Just now" "$(probe_value 'find TXT ·' '.found[0].text')"
}

settings_applet_order() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set panel-applet-order "['one', 'two', 'three', 'appindicator-:1.18@/Item']"
	ext_set tray-order "['six', 'four', 'five', 'appindicator-:1.18@/Item']"
}

# applets <name...>: the ones that are shown, from left to right.
applets() {
	state '[.applets | to_entries[] | select(.value.isShown and (.key | IN('"$(printf '"%s",' "$@" | sed 's/,$//')"')))] | sort_by(.value.x, .value.y) | map(.key) | join(" ")'
}

applet() {
	place ".applets.$1"
}

saved_order() {
	gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" "$1" | tr -d "[],'"
}

scenario_applet_order() {
	local x y x2 y2 name
	for name in three two one; do
		probe_request "applet add ${name} right The icon ${name}"
	done
	sleep 2
	expect "the panel keeps the saved order" "one two three" "$(applets one two three)"
	shot 1-panel
	probe_request "applet remove one"
	sleep 1.5
	read -r x y <<<"$(applet three)"
	read -r x2 y2 <<<"$(applet two)"
	drive home "move:${x},${y}" sleep:500 hold:Control_L sleep:100 press:left sleep:200 \
		"sweep:$((x2 - x - 30)),0,30,15" sleep:300 release:left sleep:100 free:Control_L sleep:1200
	expect "moved on the panel" "three two" "$(applets two three)"
	expect "moved on the panel: the saved order" "three one two" "$(saved_order panel-applet-order | grep -oE 'one|two|three|:1[.]18' | tr '\n' ' ' | sed 's/ $//')"
	probe_request "applet add one right The icon one"
	sleep 2
	expect "back on the panel" "three one two" "$(applets one two three)"
	shot 2-panel-back

	# An icon without a text goes to the tray.
	for name in six five four; do
		probe_request "applet add ${name} right icon:face-smile-symbolic"
	done
	probe_request "applet remove six"
	sleep 2
	read -r x y <<<"$(place .trayArrow)"
	drive home "move:${x},${y}" sleep:600 click:left sleep:1500
	expect "the tray opens" "true" "$(state '.open.tray != null')"
	expect "the tray keeps the saved order" "four five" "$(applets four five)"
	shot 3-tray
	read -r x y <<<"$(applet five)"
	read -r x2 y2 <<<"$(applet four)"
	drag_icon "${x}" "${y}" "${x2}" "${y2}"
	expect "moved in the tray: the saved order" "five six four" \
		"$(saved_order tray-order | grep -oE 'four|five|six|:1[.]18' | tr '\n' ' ' | sed 's/ $//')"
	shot 4-tray-moved
}

settings_panel_space() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	gsettings set org.gnome.mutter dynamic-workspaces false
	gsettings set org.gnome.desktop.wm.preferences num-workspaces 2
}

# misplaced: what on the panel stands over something else or outside the panel. Nothing when all is well.
misplaced() {
	# shellcheck disable=SC2016
	state '(if .background.width > .background.height then ["x", "width", "y", "height"] else ["y", "height", "x", "width"] end) as [$at, $size, $across, $depth]
		| .background as $bg | $bg[$at] as $start | ($start + $bg[$size]) as $end
		| ([.panelParts[], .icons[]] | map({ name: (.name // .id), from: .[$at], to: (.[$at] + .[$size]) }) | sort_by(.from)) as $all
		| [($all[] | select(.from < $start or .to > $end) | "\(.name) is outside the panel"),
			(.panelParts[] | select(.[$across] < $bg[$across] or .[$across] + .[$depth] > $bg[$across] + $bg[$depth]) | "\(.name) is wider than the panel"),
			(range(($all | length) - 1) | select($all[.].to > $all[. + 1].from + 1) | "\($all[.].name) is over \($all[. + 1].name)")]
		| join(", ")'
}

at_side() {
	[ "$(state '.background.width < .background.height')" = "true" ]
}

# check_place <label> <applet>: whether that icon shows its whole text and everything has its place.
# A panel at the side has no room for a long text; there it only has to stay on the panel.
check_place() {
	if [[ $1 != *longer ]] || ! at_side; then
		expect "$1: the text is whole" "false" "$(state ".applets[\"$2\"].isTextCut")"
	fi
	expect "$1: everything has its place" "" "$(misplaced)"
	shot "$(tr -s ' ,' '-' <<<"$1")"
}

scenario_panel_space() {
	local short long
	expect "at rest: everything has its place" "" "$(misplaced)"
	probe_request "applet add load right CPU"
	sleep 1.5
	check_place "right" load
	short=$(state '.applets.load | [.width, .height] | max')
	film longer 480,980 960x100 16
	probe_request "applet text load CPU at 100 per cent"
	sleep 1
	film_stop
	at_side || expect "right, while it gets longer: the text is whole in every picture" "true" \
		"$(filmed longer '[.frames[].state.applets.load.isTextCut] | length > 5 and all(not)')"
	check_place "right, longer" load
	long=$(state '.applets.load | [.width, .height] | max')
	at_side || expect "right, longer: it has grown" "true" "$([ "${long}" -gt "${short}" ] && echo true)"
	probe_request "applet text load CPU"
	sleep 1
	check_place "right, short again" load
	expect "right, short again: it takes no more than before" "${short}" "$(state '.applets.load | [.width, .height] | max')"

	probe_request "applet add memory left MEM"
	sleep 1.5
	check_place "left" memory
	probe_request "applet text memory MEM at 75 per cent"
	sleep 1
	check_place "left, longer" memory
	probe_request "applet remove memory"
	sleep 1.5
	expect "left, gone: everything has its place" "" "$(misplaced)"

	gsettings set org.gnome.desktop.wm.preferences num-workspaces 9
	sleep 1.5
	expect "9 workspaces: a dot for each" "9" "$(state .workspaceDots)"
	expect "9 workspaces: everything has its place" "" "$(misplaced)"
	shot 9-workspaces
	gsettings set org.gnome.desktop.wm.preferences num-workspaces 2
	sleep 1.5
	expect "2 workspaces: a dot for each" "2" "$(state .workspaceDots)"
	expect "2 workspaces: everything has its place" "" "$(misplaced)"
	shot 2-workspaces

	ext_set icon-size 30
	probe_request "applet add other right RAM"
	sleep 2.5
	expect "smaller icons: everything has its place" "" "$(misplaced)"
	at_side || expect "smaller icons: the texts are as high as the icons" "$(state '.icons[0].height')" "$(state .applets.load.height)"
	shot small-icons
}

settings_panel_keyboard() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set dynamic-panel true
	gsettings set org.gnome.desktop.input-sources sources "[('xkb', 'us'), ('xkb', 'de')]"
}

on_panel() {
	state "[.panelParts[].name] | contains([\"$1\"])"
}

layout_shown() {
	probe_value "find $1" '[.found[] | select(.type | test("Label"))] | length > 0'
}

scenario_panel_keyboard() {
	local bar x y
	bar=$(state '.topBar | join(" | ")')
	expect "GNOME shows it in its top bar" "true" "$(state .panelItems.keyboard)"
	ext_set hybrid-panel-mode true
	sleep 2.5
	expect "it is on the panel" "true" "$(on_panel keyboard)"
	expect "everything has its place" "" "$(misplaced)"
	expect "it shows the layout" "true" "$(layout_shown en)"
	shot 1-panel
	drive key:Super_L+space sleep:1500
	expect "it follows a change of the layout" "true" "$(layout_shown de)"
	shot 2-switched
	read -r x y <<<"$(place '.panelParts[] | select(.name == "keyboard")')"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
	expect "a click opens its menu" "true" "$(layout_shown German)"
	shot 3-menu
	drive key:Escape sleep:600
	gsettings set org.gnome.desktop.input-sources sources "[('xkb', 'us')]"
	sleep 2
	expect "one layout: it is gone, as in GNOME's bar" "false" "$(on_panel keyboard)"
	expect "one layout: everything has its place" "" "$(misplaced)"
	gsettings set org.gnome.desktop.input-sources sources "[('xkb', 'us'), ('xkb', 'de')]"
	sleep 2
	expect "two layouts again: it is back" "true" "$(on_panel keyboard)"
	ext_set hybrid-panel-mode false
	sleep 2
	expect "panel mode off: it is back in the top bar" "true" "$(state .panelItems.keyboard)"
	expect "panel mode off: the top bar is as it was" "${bar}" "$(state '.topBar | join(" | ")')"
	shot 4-top-bar
}

settings_tray_stays() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set dynamic-panel true
}

open_tray() {
	local x y
	read -r x y <<<"$(place .trayArrow)"
	drive home "move:${x},${y}" sleep:600 click:left sleep:1200
	expect "the tray opens" "true" "$(state '.open.tray != null')"
}

# click_text <words> [button]: clicks what shows that text, or has it as its name for screen readers.
click_text() {
	local place
	place=$(probe_value "find $1" '.found[-1] // empty | "\(.cx),\(.cy)"')
	[ -n "${place}" ] || die "nothing on the screen shows \"$1\""
	drive home "move:${place}" sleep:400 "click:${2:-left}" sleep:1000
}

# tray_stays <label>, menu_stays <label> <applet>: whether it is still open.
tray_stays() {
	expect "$1: the tray stays open" "true" "$(state '.open.tray != null')"
	shot "${1// /-}"
}

menu_stays() {
	expect "$1: the menu stays open" "true" "$(state ".applets.$2.isMenuOpen")"
}

scenario_tray_stays() {
	local bar x y
	probe_request "applet add load right CPU"
	probe_request "applet add four right icon:face-smile-symbolic"
	probe_request "applet add five right icon:face-cool-symbolic"
	sleep 1
	bar=$(state '.topBar | join(" | ")')
	ext_set hybrid-panel-mode true
	sleep 2.5
	open_tray
	expect "the tray has the icons" "four five" "$(applets four five)"
	click_text "Manage tray"
	click_text "Show on panel"
	tray_stays "shown on the panel"
	expect "shown on the panel: it is there" "true" "$(on_panel five)"
	expect "shown on the panel: the other is still in the tray" "false" "$(on_panel four)"
	expect "shown on the panel: everything has its place" "" "$(misplaced)"
	click_text "Move to tray"
	tray_stays "moved to the tray"
	expect "moved to the tray: one of two left the panel" "1" "$(state '[.panelParts[] | select(.name == "five" or .name == "load")] | length')"
	click_text "Reset"
	tray_stays "reset"
	expect "reset: as in the beginning" "load" "$(state '[.panelParts[].name | select(IN("four", "five", "load"))] | join(" ")')"
	click_text "Done"
	probe_request "applet add six right icon:face-wink-symbolic"
	sleep 1.5
	tray_stays "another icon in the tray"
	expect "another icon in the tray: it is there" "true" "$(state .applets.six.isShown)"
	probe_request "applet remove six"
	sleep 1.5
	tray_stays "that icon gone"
	probe_request "applet add seven right RAM"
	sleep 1.5
	tray_stays "another icon on the panel"
	expect "another icon on the panel: it is there" "true" "$(on_panel seven)"
	read -r x y <<<"$(applet four)"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
	menu_stays "a tray icon clicked" four
	probe_request "applet remove seven"
	sleep 1.5
	menu_stays "an icon gone from the panel" four
	shot tray-menu
	drive key:Escape sleep:600 home move:300,200 sleep:200 click:left sleep:800
	expect "a click elsewhere closes the tray" "false" "$(state '.open.tray != null')"

	read -r x y <<<"$(applet load)"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
	menu_stays "a panel icon clicked" load
	probe_request "applet add seven right RAM"
	sleep 1.5
	menu_stays "another icon on the panel" load
	probe_request "applet remove seven"
	sleep 1.5
	menu_stays "that icon gone" load
	shot panel-menu
	drive key:Escape sleep:600
	ext_set hybrid-panel-mode false
	sleep 2
	expect "panel mode off: the top bar is as it was" "${bar}" "$(state '.topBar | join(" | ")')"
}

settings_tray_changes() {
	settings_tray_stays
	ext_set hybrid-panel-mode true
}

scenario_tray_changes() {
	local x y size key
	probe_request "applet add load right CPU"
	probe_request "applet add four right icon:face-smile-symbolic"
	probe_request "applet add five right icon:face-cool-symbolic"
	probe_request "applet add drawn right picture"
	sleep 2

	size=$(($(gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" icon-size) + 16))
	ext_set icon-size "${size}"
	sleep 2
	expect "larger icons: every part of the panel is as high as they are" "" \
		"$(state '[.panelParts[] | select(.name != "workspaces" and .height != '"$((size + 4))"') | "\(.name) is \(.height)"] | join(", ")')"
	expect "larger icons: everything has its place" "" "$(misplaced)"
	shot 1-larger

	open_tray
	expect "the picture is in the tray" "true" "$(state .applets.drawn.isShown)"
	shot 2-tray
	click_text "Manage tray"
	click_text "Show on panel"
	expect "one shown on the panel" "1" "$(state '[.panelParts[] | select(.name | IN("four", "five", "drawn"))] | length')"
	click_text "Done"
	for key in tray-panel-indicators tray-wide-indicators tray-order; do
		gsettings --schemadir "${EXT_DIR}/schemas" reset "${SCHEMA_ID}" "${key}"
	done
	sleep 1.5
	expect "tidied up in the settings: none on the panel" "0" "$(state '[.panelParts[] | select(.name | IN("four", "five", "drawn"))] | length')"

	read -r x y <<<"$(applet four)"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
	menu_stays "a tray icon clicked" four
	probe_request "applet add six right icon:face-wink-symbolic"
	sleep 1.5
	menu_stays "another icon for the tray" four
	shot 3-menu
	drive key:Escape sleep:1200
	expect "the menu closed: the new icon is in the tray" "true" "$(state .applets.six.isShown)"
	read -r x y <<<"$(applet four)"
	drive home "move:${x},${y}" sleep:400 click:left sleep:1000
	probe_request "applet remove six"
	sleep 1.5
	menu_stays "an icon gone from the tray" four
	shot 4-gone
	probe_request "applet remove four"
	sleep 1.5
	expect "gone with its menu open: the others stay" "true true" "$(state '"\(.open.tray != null) \(.applets.five.isShown)"')"
	shot 5-after
	drive key:Escape sleep:600
	expect "Escape closes the tray" "true" "$(state '.open.tray == null')"

	open_window "perf a"
	sleep 2.5
	open_tray
	drive key:Escape sleep:600
	expect "Escape closes it over a window too" "true" "$(state '.open.tray == null')"
	expect "then the window has the keys again" "true" "$(state '.windows[0].isFocused')"
}

settings_banners() {
	settings_tray_changes
}

# The panel is at the bottom, with the clock at its right end.
scenario_banners() {
	local place
	gdbus call --session --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications \
		--method org.freedesktop.Notifications.Notify tare 0 "" "First" "Above the clock" "[]" "{'urgency': <byte 2>}" 5000 >/dev/null
	sleep 2
	place='.banner | if . == null then "gone" elif .y > 540 then "above the panel" elif .x > 1200 then "top right" else "elsewhere" end'
	expect "a banner comes up above the panel" "above the panel" "$(state "${place}")"
	shot 1-panel
	probe_request banners-right
	sleep 1.5
	expect "another extension moves the banners to the right" "top right" "$(state "${place}")"
	shot 2-right
}

settings_applet_drag() {
	settings_tray_changes
	ext_set panel-applet-order "['one', 'two', 'three', 'later']"
}

scenario_applet_drag() {
	local x y x2 _ name driver warnings
	# GNOME writes some of its own while it starts.
	warnings=$(criticals_count)
	for name in three two one; do
		probe_request "applet add ${name} right Icon ${name}"
	done
	sleep 2
	expect "at the start" "one two three" "$(applets one two three)"
	read -r x y <<<"$(applet one)"
	read -r x2 y2 <<<"$(applet three)"
	film drag 560,840 1100x240 40
	drive home "move:${x},${y}" sleep:500 hold:Control_L sleep:100 press:left sleep:200 \
		"sweep:$((x2 - x)),0,20,15" sleep:1500 sweep:4,0,2,15 sleep:300 release:left sleep:100 free:Control_L sleep:1200 &
	driver=$!
	sleep 2
	probe_request "applet add later right Later"
	wait "${driver}"
	film_stop
	expect "an icon came meanwhile: the order" "two three one later" "$(applets one two three later)"
	expect "an icon came meanwhile: everything has its place" "" "$(misplaced)"
	expect "an icon came meanwhile: the one that is dragged stays at the pointer" "true" \
		"$(filmed drag '[.frames[].state.applets.one.cx] | .[(map(. > '"$((x2 - 12))"') | index(true)):] | min > '"$((x2 - 30))")"
	shot 1-dropped

	probe_request "applet remove two"
	probe_request "applet remove three"
	sleep 1
	ext_set hybrid-panel-mode false
	sleep 2
	expect "panel mode off: the icons that are left are back" "true" "$(state '.topBar | join(" ") | contains("one") and contains("later")')"
	expect "no new warnings in the log" "${warnings}" "$(criticals_count)"
}

settings_tray_clicks() {
	settings_tray_stays
	ext_set hybrid-panel-mode true
}

# click_tray <step...>: does the steps on the first icon in the tray, and closes what they opened.
click_tray() {
	local x y
	read -r x y <<<"$(applet four)"
	drive home "move:${x},${y}" sleep:400 "$@" sleep:1000
}

scenario_tray_clicks() {
	local x y opened seen
	seen=$(mktemp -u "${TMPDIR:-/tmp}/tare-dock-seen.XXXXXX")
	probe_request "applet add four right icon:face-smile-symbolic"
	probe_request "applet add five right icon:face-cool-symbolic"
	sleep 2
	open_tray
	# Its place is asked for first: the shell answers one question at a time.
	read -r x y <<<"$(applet four)"
	drive home "move:${x},${y}" sleep:400 press:left sleep:200 sweep:60,0,20,15 "until:${seen}" key:Escape sleep:500 release:left sleep:1000 &
	wait_for '.dragCopies > 0'
	expect "dragged: a copy follows the pointer" "true" "$(state '.dragCopies > 0')"
	touch "${seen}"
	wait $!
	rm -f "${seen}"
	expect "drag called off: no menu opens" "0" "$(state .applets.four.opened)"
	expect "drag called off: the icons are where they were" "four five" "$(applets four five)"
	click_tray click:left
	expect "a click after it opens the menu" "1" "$(state .applets.four.opened)"
	shot 1-after-a-drag
	drive key:Escape sleep:800
	expect "the tray is still open" "true" "$(state '.open.tray != null')"

	opened=$(state .applets.four.opened)
	click_tray press:left sleep:600 release:left
	expect "a slow click opens the menu" "$((opened + 1))" "$(state .applets.four.opened)"
	drive key:Escape sleep:800

	opened=$(state .applets.four.opened)
	click_tray click:right
	expect "a right click reaches the icon" "right" "$(state '.applets.four.clicks[-1]')"
	expect "a right click opens the menu" "$((opened + 1))" "$(state .applets.four.opened)"
	shot 2-right
	drive key:Escape sleep:800

	opened=$(state .applets.four.opened)
	click_tray click:middle
	expect "a middle click reaches the icon" "middle" "$(state '.applets.four.clicks[-1]')"
	expect "a middle click is the icon's own affair: no menu" "${opened}" "$(state .applets.four.opened)"
	expect "a middle click leaves the tray open" "true" "$(state '.open.tray != null')"
	shot 3-middle
}

settings_dodge_drag() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set hide-mode intelligent
}

# drag_window <label> <from-x> <from-y> <dy>: drags the window under that point down or up with
# Super and the mouse, moves it from side to side there for two seconds, and lets it go.
drag_window() {
	film "$1" 460,440 1000x640 40
	drive home "move:$2,$3" sleep:300 hold:Super_L press:left sleep:200 "sweep:0,$4,30,15" \
		sweep:120,0,40,15 sweep:-120,0,40,15 sweep:120,0,40,15 sweep:-120,0,40,15 \
		release:left free:Super_L sleep:800
	film_stop
}

# while_moving <film> <hidden, true or false>: whether the dock was seen that way while the window
# was still being moved.
while_moving() {
	# shellcheck disable=SC2016
	filmed "$1" '[.frames[].state] as $f | any(range(($f | length) - 1);
		$f[.].dock.isHidden == '"$2"' and $f[.].windows[0].x != $f[. + 1].windows[0].x)'
}

scenario_dodge_drag() {
	local x y
	open_window "perf dragged"
	sleep 2
	read -r x y <<<"$(state '.windows[0] | "\(.x + 320) \(.y + 200)"')"
	drag_window over "${x}" "${y}" 400
	expect "the window is over the dock" "true" "$(state '.windows[0].y + .windows[0].height > .dock.y')"
	expect "the dock hides while the window is still being dragged" "true" "$(while_moving over true)"
	expect "it is hidden afterwards" "true" "$(state .dock.isHidden)"
	shot 1-over

	# The same the other way round, with a delay that is longer than the time between two checks.
	ext_set unhide-delay 200
	read -r x y <<<"$(state '.windows[0] | "\(.x + 320) \(.y + 200)"')"
	drag_window away "${x}" "${y}" -400
	expect "the dock comes back while the window is still being dragged" "true" "$(while_moving away false)"
	expect "it is there afterwards" "false" "$(state .dock.isHidden)"
	shot 2-away
	close_windows
}

settings_menu_closed() {
	settings_folder_drag
	ext_set hide-mode intelligent
}

# on_hidden_dock <jq filter for an icon> <left|right>: calls the hidden dock up with the pointer,
# clicks that icon and moves onto what opened. For a dock at the bottom, or on the left with
# PERF_SETTINGS="dock-position=LEFT". It waits on the top bar first: a pointer that was over a window
# when the last driver ended has no cursor until it meets something else, and calls no dock up.
on_hidden_dock() {
	local x y
	read -r x y <<<"$(place "$1")"
	if at_left; then
		drive home sleep:200 move:0,540 move:-200,0 sleep:1200 "move:30,$((y - 540))" sleep:500 "click:$2" sleep:900 move:150,0 sleep:600
	else
		drive home sleep:200 move:960,2000 sleep:1200 "move:$((x - 960)),-30" sleep:500 "click:$2" sleep:900 move:0,-150 sleep:600
	fi
}

at_left() {
	[ "$(gsettings --schemadir "${EXT_DIR}/schemas" get "${SCHEMA_ID}" dock-position)" = "'LEFT'" ]
}

# check_closing <label> <menu> <step...>: whether the dock stays for the menu and goes with it.
check_closing() {
	local label="$1" menu="$2"
	shift 2
	expect "${label}: it is open" "true" "$(state ".open.${menu} != null")"
	expect "${label}: the dock stays for it" "false" "$(state .dock.isHidden)"
	shot "${label// /-}"
	drive "$@" sleep:1500
	expect "${label}: it is closed" "false" "$(state ".open.${menu} != null")"
	expect "${label}: the dock hides again" "true" "$(state .dock.isHidden)"
}

# wait_for <jq filter>: waits until the state says so, at most about 15 seconds.
wait_for() {
	for _ in $(seq 50); do
		[ "$(state "$1")" != true ] || return 0
		sleep 0.2
	done
}

# check_staying <label> <step...>: whether the dock is still there after these steps, the last of
# which closes the menu. When the driver ends, the pointer leaves the dock with it, so the driver
# holds on until the dock has been looked at, however slow the computer is.
check_staying() {
	local label="$1" driver seen
	shift
	seen=$(mktemp -u "${TMPDIR:-/tmp}/tare-dock-seen.XXXXXX")
	expect "${label}: it was open" "true" "$(state '.open | any(. != null)')"
	drive "$@" "until:${seen}" &
	driver=$!
	wait_for '.open | all(. == null)'
	sleep 2
	expect "${label}: no menu is open" "true" "$(state '.open | all(. == null)')"
	expect "${label}: the dock stays" "false" "$(state .dock.isHidden)"
	touch "${seen}"
	wait "${driver}"
	rm -f "${seen}"
}

scenario_menu_closed() {
	local folder='.icons[] | select(.id | startswith("folder:"))' app='.icons[] | select(.id == "tare-app-4.desktop")'
	local push=("move:960,500" "move:0,2000") back=move:0,150
	! at_left || { push=("move:300,540" "move:-2000,0") back=move:-150,0; }
	open_window "perf maximized" maximized
	sleep 2.5
	expect "a maximized window hides the dock" "true" "$(state .dock.isHidden)"
	on_hidden_dock "${app}" right
	check_closing "app menu" context key:Escape
	on_hidden_dock "${folder}" left
	check_closing "folder" folder key:Escape
	on_hidden_dock "${folder}" left
	check_closing "folder left with a click" folder home move:300,200 sleep:300 click:left
	on_hidden_dock "${folder}" right
	check_closing "folder menu" context key:Escape
	# The pointer pushes against the edge of the screen meanwhile, which calls the dock up as well.
	on_hidden_dock "${folder}" left
	check_closing "folder left over the screen edge" folder home "${push[@]}" sleep:500 home move:300,200 sleep:300 click:left
	# With the pointer still there, the dock stays.
	on_hidden_dock "${folder}" left
	check_staying "folder closed with the pointer on the dock" "${back}" sleep:300 key:Escape
	drive home move:960,300 sleep:1000
	on_hidden_dock "${folder}" left
	check_staying "folder closed with the pointer at the screen edge" "${push[1]}" sleep:300 key:Escape
	drive home move:960,300 sleep:1000
	close_windows
	sleep 1
	expect "the dock comes back" "false" "$(state .dock.isHidden)"
}

settings_panel_menu_closed() {
	settings_folder_drag
	# More than fit, so that the overflow menu has something to show.
	stand_in_apps 40
	ext_set hide-mode intelligent
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	ext_set start-menu true
}

# The same for the menus of panel mode, with the pointer pushed against the edge while each is open.
scenario_panel_menu_closed() {
	local tray away=(home "move:960,500" "move:0,2000" sleep:500 home "move:1500,300" sleep:300 click:left)
	probe_request "applet add stand-in right CPU"
	open_window "perf half"
	sleep 2.5
	tray=$(state '.trayArrow.cx')
	# On the left half only. Each step ends over the desktop on the right: a pointer that goes with its
	# driver over a window comes back without a cursor, and the dock takes that for a game that hides it.
	# Placed only now: the window's icon moves the tray, whose place is not known while hidden.
	drive home move:1500,300 key:Super_L+Left sleep:1500
	expect "a window over it hides the panel" "true" "$(state .dock.isHidden)"
	on_hidden_dock '.icons[] | select(.id == "app-grid")' left
	check_closing "start menu" start "${away[@]}"
	on_hidden_dock "{ cx: ${tray}, cy: 1050 }" left
	check_closing "tray" tray "${away[@]}"
	on_hidden_dock '.icons[] | select(.id == "overflow")' left
	check_closing "overflow menu" overflow "${away[@]}"
	close_windows
}

settings_fullscreen_behind() {
	WITH_PROBE=1
	stand_in_apps 3
	ext_set hide-mode none
	gsettings set org.gnome.desktop.wm.keybindings toggle-fullscreen "['F11']"
}

# in_front <title>: checks which window has the focus, so that a mix-up shows as such.
in_front() {
	expect "$1 is in front" "$1" "$(state '[.windows[] | select(.isFocused) | .title] | join(" ")')"
}

# dock_place: how the dock stands, and the height windows may use on its monitor.
dock_place() {
	state '"\(if .dock.isHidden then "hidden" else "shown" end) \(.dock.offset | join(",")) \(.workArea.height)"'
}

scenario_fullscreen_behind() {
	local rest round height to_edge=move:0,2000 from_edge=move:0,-600
	rest=$(dock_place)
	height=${rest##* }
	! at_left || { to_edge=move:-2000,0 from_edge=move:600,0; }
	open_window "slides" fullscreen
	sleep 2.5
	in_front slides
	expect "always shown: fullscreen hides the dock" "true" "$(state .dock.isHidden)"
	open_window "notes" maximized
	sleep 2.5
	for round in 1 2 3; do
		in_front notes
		expect "always shown, round ${round}: the dock is back over the fullscreen window" "${rest}" "$(dock_place)"
		expect "always shown, round ${round}: the maximized window leaves the dock its space" "${height}" \
			"$(state '.windows[] | select(.title == "notes") | .height')"
		shot "1-round-${round}"
		drive key:Alt_L+Tab sleep:1200
		in_front slides
		expect "always shown, round ${round}: fullscreen hides it" "true" "$(state .dock.isHidden)"
		drive key:Alt_L+Tab sleep:1200
	done

	ext_set hide-mode intelligent
	sleep 1
	expect "intelligent: the maximized window hides the dock" "true" "$(state .dock.isHidden)"
	drive home move:960,540 "${to_edge}" sleep:1500
	expect "intelligent: the pointer calls it up" "false" "$(state .dock.isHidden)"
	shot 2-called-up
	drive "${from_edge}" sleep:1200 key:Alt_L+Tab sleep:1200 "${to_edge}" sleep:1500
	in_front slides
	expect "intelligent: not over the fullscreen window" "true" "$(state .dock.isHidden)"
	close_windows
	drive "${from_edge}" sleep:1000
	expect "intelligent: it is back once both are gone" "false" "$(state .dock.isHidden)"
}

settings_fullscreen_space() {
	settings_fullscreen_behind
}

# One window that goes fullscreen and back with F11, as a video or a browser does.
scenario_fullscreen_space() {
	local rest round height pause
	rest=$(dock_place)
	height=${rest##* }
	open_window "video" maximized
	sleep 2.5
	expect "maximized: the dock keeps its space" "${rest}" "$(dock_place)"
	# Leaving at different moments, also while the dock is still sliding out.
	for pause in 2000 300 150 60; do
		for round in 1 2; do
			drive key:F11 "sleep:${pause}" key:F11 sleep:1800
			expect "after ${pause} ms, round ${round}: the dock and its space are as before" "${rest}" "$(dock_place)"
			expect "after ${pause} ms, round ${round}: the window leaves the dock its space" "${height}" "$(state '.windows[0].height')"
		done
	done
	shot 1-after
	close_windows
}

settings_effect_overlap() {
	WITH_PROBE=1
	stand_in_apps 1
	ext_set minimize-effect magic-lamp
	ext_set window-effect-speed 1500
}

# check_window <label> <minimized, true or false>: whether the window is all there or all gone.
check_window() {
	local shown=true
	[ "$2" = false ] || shown=false
	expect "$1: minimized, shown, opacity, effects" "$2 ${shown} 255 0" \
		"$(state '.windows[0] | "\(.isMinimized) \(.isShown) \(.opacity) \(.effects)"')"
}

switch_dock() {
	local ids="'${PROBE_UUID}'"
	[ "$1" = off ] || ids="'${UUID}', ${ids}"
	gsettings set org.gnome.shell enabled-extensions "[${ids}]"
}

scenario_effect_overlap() {
	open_window "perf a"
	sleep 2.5
	film back 460,140 1000x940 50
	drive key:Super_L+h sleep:500 key:Alt_L+Tab sleep:2600
	film_stop
	expect "restored half way: one effect at a time" "true" "$(filmed back 'all(.frames[]; .state.windows[0].effects <= 1)')"
	expect "restored half way: it turns round where it is" "true" \
		"$(filmed back '[.frames[].state.windows[0].progress[]] | max | . > 0.1 and . < 0.7')"
	# shellcheck disable=SC2016
	expect "restored half way: it stays on the screen" "true" \
		"$(filmed back '[.frames[].state.windows[0]] | (map(.isMinimized) | index(true)) as $m | .[$m:] | (map(.isMinimized) | index(false)) as $r | .[$r:] | all(.isShown)')"
	check_window "restored half way" false
	shot 1-restored

	drive key:Super_L+h sleep:2600
	check_window "minimized" true
	film again 460,140 1000x940 50
	drive key:Alt_L+Tab sleep:500 key:Super_L+h sleep:2600
	film_stop
	expect "minimized half way back: one effect at a time" "true" "$(filmed again 'all(.frames[]; .state.windows[0].effects <= 1)')"
	expect "minimized half way back: it turns round where it is" "true" \
		"$(filmed again '[.frames[].state.windows[0].progress[]] | min | . > 0.3 and . < 0.9')"
	check_window "minimized half way back" true
	shot 2-minimized

	# The dock switched off while the window is on its way. The shell's own animations then have to
	# find the window as if the dock had never touched it.
	drive key:Alt_L+Tab sleep:500
	switch_dock off
	drive sleep:2000 key:Super_L+h sleep:1000
	switch_dock on
	sleep 2.5
	check_window "dock off while restoring, then minimized without it" true
	drive key:Alt_L+Tab sleep:2600
	check_window "restored with the dock back" false
	drive key:Super_L+h sleep:500
	switch_dock off
	drive sleep:2000 key:Alt_L+Tab sleep:1000 key:Super_L+h sleep:1000
	switch_dock on
	sleep 2.5
	check_window "dock off while minimizing, then restored and minimized without it" true
	close_windows
}

settings_fade_overlap() {
	WITH_PROBE=1
	stand_in_apps 1
	ext_set minimize-effect none
	ext_set window-effect-speed 1500
	ext_set show-desktop-button true
}

# The "show desktop" button fades the windows out and in. It is pressed again half way.
scenario_fade_overlap() {
	local x y
	open_window "perf a"
	sleep 2.5
	read -r x y <<<"$(place '.icons[] | select(.id == "dhruva-desktop-module")')"
	film back 460,140 1000x940 50
	drive home "move:${x},${y}" sleep:500 click:left sleep:350 click:left sleep:1800
	film_stop
	expect "back half way: the window began to go" "true" "$(filmed back 'any(.frames[].state.windows[0]; .isMinimized and .opacity < 255)')"
	expect "back half way: it does not blink" "true" "$(filmed back '[.frames[].state.windows[0].opacity] | min > 60')"
	check_window "back half way" false
	shot 1-back
	drive home sleep:300 key:Super_L+h sleep:1200
	check_window "then minimized by the shell" true
	drive key:Alt_L+Tab sleep:1200
	check_window "then restored by the shell" false
	drive home "move:${x},${y}" sleep:500 click:left sleep:1500 click:left sleep:350 click:left sleep:1800
	check_window "away half way back" true
	drive home key:Alt_L+Tab sleep:1200
	check_window "then restored by the shell again" false
	close_windows
}

settings_preview_gone() {
	WITH_PROBE=1
	stand_in_apps 1
	ext_set hover-zoom true
	ext_set show-apps-preview true
}

# How many cards on the screen show the window with that title.
cards() {
	probe_value "find $1" '[.found[] | select(.type | test("Label"))] | length'
}

# card <title>: the middle of the title on that window's card, as "x y".
card() {
	probe_value "find $1" '[.found[] | select(.type | test("Label"))][0] | "\(.cx) \(.cy)"'
}

# Two windows of one app; one of them goes by itself while its card is on the screen.
two_windows() {
	local title
	for title in "Report one" "Report two"; do
		gjs -m "${HERE}/window.js" "${title}" --app=tare-app-1 >/dev/null 2>&1 &
		WINDOW_PIDS+=("$!")
		sleep 1.5
	done
}

lose_second_window() {
	kill "${WINDOW_PIDS[1]}"
	wait "${WINDOW_PIDS[1]}" 2>/dev/null || true
	unset 'WINDOW_PIDS[1]'
	sleep 1
}

scenario_preview_gone() {
	local x y x1 y1 x2 y2
	two_windows
	read -r x y <<<"$(icon 1)"
	drive home "move:${x},${y}" sleep:1500
	expect "preview: both windows have a card" "1 1" "$(cards "Report one") $(cards "Report two")"
	shot 1-preview
	read -r x1 y1 <<<"$(card "Report one")"
	read -r x2 y2 <<<"$(card "Report two")"
	drive "move:$((x1 - x)),$((y1 - y))" sleep:1500 "move:$((x2 - x1)),$((y2 - y1))" sleep:1800
	expect "preview: the large one follows the pointer to the other card" "Report two 255" "$(state '.peek | "\(.title) \(.opacity)"')"
	# Back onto the first card, off its edge for a moment, and onto it again.
	drive "move:$((x1 - x2)),$((y1 - y2))" sleep:50 move:0,60 sleep:40 move:0,-60 sleep:1800
	expect "preview: also when it slips off that card for a moment" "Report one 255" "$(state '.peek | "\(.title) \(.opacity)"')"
	shot 2-large
	drive home sleep:800 "move:${x},${y}" sleep:1500
	lose_second_window
	expect "preview: only the window that is left has one" "1 0" "$(cards "Report one") $(cards "Report two")"
	shot 3-preview-one-gone
	drive home sleep:800
	close_windows
	sleep 1

	two_windows
	read -r x y <<<"$(icon 1)"
	drive home "move:${x},${y}" sleep:600 click:right sleep:1200
	expect "menu: both windows have a card" "1 1" "$(cards "Report one") $(cards "Report two")"
	shot 4-menu
	lose_second_window
	expect "menu: only the window that is left has one" "1 0" "$(cards "Report one") $(cards "Report two")"
	shot 5-menu-one-gone
	drive key:Escape sleep:600
	close_windows
}

settings_preview_drop() {
	settings_preview_gone
	# The dock has to stay in reach while a maximized window is open.
	ext_set hide-mode none
}

grid_folders() {
	gsettings get org.gnome.desktop.app-folders folder-children | grep -o "'[^']*'" | wc -l
}

# makes_folder <label>: drags an app of the app grid onto its neighbour and checks that GNOME makes
# a folder of the two. Anything of the dock that is left over the grid, seen or not, takes the drop.
makes_folder() {
	local before x y x2 y2
	before=$(grid_folders)
	probe_request show-apps
	sleep 1.5
	read -r x y x2 y2 <<<"$(probe_value grid-pair '"\(.from.x) \(.from.y) \(.to.x) \(.to.y)"')"
	drive home "move:${x},${y}" sleep:400 press:left sleep:300 \
		"sweep:$((x2 - x)),$((y2 - y)),30,15" sleep:900 release:left sleep:1000
	expect "$1: two apps of the grid make a folder" "$((before + 1))" "$(grid_folders)"
	shot "$1"
	drive key:Escape sleep:600 key:Escape sleep:1000
}

# The large preview is as big as its window, here a maximized one, so it covers the app grid.
scenario_preview_drop() {
	local x y x1 y1 x2 y2
	makes_folder before-any-preview
	gjs -m "${HERE}/window.js" "Report one" maximized --app=tare-app-1 >/dev/null 2>&1 &
	WINDOW_PIDS+=("$!")
	sleep 1.5
	gjs -m "${HERE}/window.js" "Report two" --app=tare-app-1 >/dev/null 2>&1 &
	WINDOW_PIDS+=("$!")
	sleep 1.5

	read -r x y <<<"$(icon 1)"
	drive home "move:${x},${y}" sleep:1500
	read -r x1 y1 <<<"$(card "Report one")"
	read -r x2 y2 <<<"$(card "Report two")"
	drive "move:$((x1 - x)),$((y1 - y))" sleep:1300
	expect "the large preview shows" "Report one 255" "$(state '.peek | "\(.title) \(.opacity)"')"
	drive home sleep:1500
	makes_folder preview-left

	# Quickly from card to card, so that one preview starts while the other still fades.
	drive home "move:${x},${y}" sleep:1500 "move:$((x1 - x)),$((y1 - y))" sleep:700 \
		"move:$((x2 - x1)),$((y2 - y1))" sleep:120 "move:$((x1 - x2)),$((y1 - y2))" sleep:1500
	expect "it shows again after it was away" "Report one 255" "$(state '.peek | "\(.title) \(.opacity)"')"
	shot large-again
	# Off the card and back onto it while the preview fades out.
	drive home sleep:250 "move:${x},${y}" sleep:1200 "move:$((x1 - x)),$((y1 - y))" sleep:1300
	expect "it shows again after it was left for a moment" "Report one 255" "$(state '.peek | "\(.title) \(.opacity)"')"
	drive home sleep:1500
	makes_folder previews-in-a-row

	drive home "move:${x},${y}" sleep:1500 "move:$((x1 - x)),$((y1 - y))" sleep:1300 click:left sleep:1200
	makes_folder preview-clicked
	close_windows
}

settings_zoom_leave() {
	settings_folder_drag
	ext_set hover-zoom true
}

widest() {
	state '[.icons[].width] | max'
}

# leaves <label> <step...>: goes onto the first icon, does the steps, and checks that no icon is
# still zoomed a second later.
leaves() {
	local label="$1"
	shift
	drive home "move:${ICON_X},${ICON_Y}" sleep:500 "$@" sleep:1000
	expect "${label}: no icon is still zoomed" "${REST_WIDTH}" "$(widest)"
}

scenario_zoom_leave() {
	local gap folder_x
	REST_WIDTH=$(widest)
	read -r ICON_X ICON_Y <<<"$(icon 4)"
	read -r folder_x _ <<<"$(place '.icons[] | select(.id | startswith("folder:"))')"
	drive home "move:${ICON_X},${ICON_Y}" sleep:500
	expect "the pointer zooms the icons" "true" "$([ "$(widest)" -gt "${REST_WIDTH}" ] && echo true)"
	leaves "plain" move:0,-400
	for gap in 10 30 80 170 200; do
		leaves "in and out every ${gap} ms" move:0,-400 "sleep:${gap}" move:0,400 "sleep:${gap}" move:0,-400 \
			"sleep:${gap}" move:0,400 "sleep:${gap}" move:0,-400
	done
	leaves "from the end of the dock" sweep:900,0,30,8
	leaves "app menu, closed away from the dock" click:right sleep:800 move:0,-400 sleep:300 key:Escape
	leaves "app menu, closed by a click elsewhere" click:right sleep:800 move:-500,-400 sleep:300 click:left
	leaves "folder, closed away from the dock" "move:$((folder_x - ICON_X)),0" sleep:300 click:left sleep:900 move:0,-400 sleep:300 key:Escape
	leaves "pushed off the dock with a button down" press:right sleep:100 sweep:0,-400,10,10 release:right
	ext_set lock-icons true
	sleep 1
	leaves "locked icon, dragged off" press:left sleep:100 sweep:0,-400,20,10 release:left
	leaves "locked icon, dragged off and held" press:left sleep:100 sweep:0,-400,20,10 sleep:900 release:left
	leaves "overview opened and left" key:Super_L sleep:1500 move:0,-400 sleep:200 key:Super_L
	leaves "another app opened" sleep:200 click:left sleep:60 move:0,-400 sleep:2000
	shot 1-after
	close_windows
}

COVER_PORT=18930

settings_cover_switch() {
	WITH_PROBE=1
	settings_music
}

# Two songs, the second with a cover that takes three seconds, and back to the first before it is there.
scenario_cover_switch() {
	local base="http://127.0.0.1:${COVER_PORT}" server player
	gjs -m "${HERE}/coverServer.js" "${COVER_PORT}" &
	server=$!
	sleep 1
	gjs -m "${HERE}/player.js" 11 1 \
		"--tracks=First|${base}/2050e0/0/a.png|3000,Second|${base}/e03020/3000/b.png|1000,First|${base}/2050e0/0/a.png|0" &
	player=$!
	sleep 2.5
	expect "the first song shows its cover" "${base}/2050e0/0/a.png" "$(state .cover)"
	sleep 6
	expect "back on the first song, its cover is still there" "${base}/2050e0/0/a.png" "$(state .cover)"
	shot 1-first-again
	wait "${player}"
	kill "${server}" 2>/dev/null || true
}

settings_late_dock() {
	WITH_PROBE=1
	LATE_DOCK=1
}

scenario_late_dock() {
	expect "the overview nobody asked for is closed" "false" "$(state '.isOverviewOpen')"
	shot 1-after-start
	drive key:Super_L sleep:1500
	expect "Super opens the overview" "true" "$(state '.isOverviewOpen')"
	drive key:Super_L sleep:1500
	expect "Super closes it" "false" "$(state '.isOverviewOpen')"
}

# None of these changes an icon: they are read when they are used, or they change only the
# layout, the badges or the previews.
# The Trash of this session has its files in the session's own folder, but GNOME's Trash also covers
# the drives of this computer. cmd_run hides those from this scenario, see hide_drives.
settings_trash_empty() {
	WITH_PROBE=1
	stand_in_apps 2
	ext_set show-trash true
}

# in_trash: the names of what is in the Trash.
in_trash() {
	gio list trash:/// | LC_ALL=C sort | paste -sd' '
}

# only_own_trash: stops the run if the Trash has anything but the two files of the scenario. The
# Trash may take a moment to list a file that was just put there.
only_own_trash() {
	local _
	for _ in {1..20}; do
		[ "$(in_trash)" != "tare-old.txt tare-older.txt" ] || return 0
		sleep 0.5
	done
	die "the Trash lists $(gio list trash:/// | wc -l) things, not the 2 that were put there, so nothing was emptied. If it lists none, run this scenario on its own: see tools/README.md"
}

# on_screen <words>: whether something on the screen shows them.
on_screen() {
	probe_value "find $1" '.found | length > 0'
}

trash_menu() {
	local x y
	read -r x y <<<"$(place '.icons[] | select(.id == "dhruva-sys-trash")')"
	drive home "move:${x},${y}" sleep:500 click:right sleep:1500
}

scenario_trash_empty() {
	local name
	trash_menu
	expect "an empty Trash says so" "true" "$(on_screen 'Trash is Empty')"
	drive key:Escape sleep:800
	for name in tare-old.txt tare-older.txt; do
		echo 'plain words in a file' >"${HOME}/${name}"
		gio trash "${HOME}/${name}"
	done
	only_own_trash

	trash_menu
	shot 1-menu
	click_text 'Empty Trash'
	expect "it asks first" "true" "$(on_screen 'Empty Trash?')"
	shot 2-question
	drive key:Escape sleep:1200
	expect "Escape: the question is gone" "false" "$(on_screen 'Empty Trash?')"
	expect "Escape: nothing is deleted" "tare-old.txt tare-older.txt" "$(in_trash)"

	trash_menu
	click_text 'Empty Trash'
	click_text 'Cancel'
	expect "Cancel: the question is gone" "false" "$(on_screen 'Empty Trash?')"
	expect "Cancel: nothing is deleted" "tare-old.txt tare-older.txt" "$(in_trash)"

	trash_menu
	click_text 'Empty Trash'
	only_own_trash
	click_text 'Empty Trash'
	expect "the button: the question is gone" "false" "$(on_screen 'Empty Trash?')"
	expect "the button: the Trash is empty" "" "$(in_trash)"
	trash_menu
	expect "the menu says so" "true" "$(on_screen 'Trash is Empty')"
	shot 3-empty
	drive key:Escape sleep:600
}

settings_preview_buttons() {
	WITH_PROBE=1
	stand_in_apps 2
	# A maximized window must not send the dock away.
	ext_set hide-mode none
	ext_set show-apps-preview true
}

# card_button <preview|menu> <icon>: opens the card of the window and clicks the button with that
# icon. The buttons show only while the pointer is on the card.
card_button() {
	local x y x1 y1 x2 y2 button=()
	[ "$1" = preview ] || button=(click:right sleep:900)
	read -r x y <<<"$(icon 1)"
	drive home "move:${x},${y}" sleep:1300 "${button[@]}"
	read -r x1 y1 <<<"$(card 'Report one')"
	drive "move:$((x1 - x)),$((y1 - y))" sleep:700
	read -r x2 y2 <<<"$(probe_value "find $2" '.found | last // empty | "\(.cx) \(.cy)"')"
	if [ -z "${x2}" ]; then
		expect "$1: the card has $2" "true" "false"
		return
	fi
	shot "$1-$2"
	drive "move:$((x2 - x1)),$((y2 - y1))" sleep:400 click:left sleep:600 home sleep:1200
}

scenario_preview_buttons() {
	local where
	for where in preview menu; do
		gjs -m "${HERE}/window.js" "Report one" --app=tare-app-1 >/dev/null 2>&1 &
		WINDOW_PIDS+=("$!")
		sleep 2
		card_button "${where}" window-maximize-symbolic
		expect "${where}: maximized" "true" "$(state '.windows[0].isMaximized')"
		card_button "${where}" window-restore-symbolic
		expect "${where}: as large as before" "false" "$(state '.windows[0].isMaximized')"
		card_button "${where}" window-minimize-symbolic
		expect "${where}: minimized" "true" "$(state '.windows[0].isMinimized')"
		card_button "${where}" view-fullscreen-symbolic
		expect "${where}: back on the screen" "false true" "$(state '.windows[0] | "\(.isMinimized) \(.isShown)"')"
		card_button "${where}" window-close-symbolic
		expect "${where}: closed" "0" "$(state '.windows | length')"
		close_windows
	done
}

settings_accent_color() {
	WITH_PROBE=1
	stand_in_apps 2
	gsettings set org.gnome.desktop.interface accent-color blue
	ext_set show-notification-badges true
	ext_set notification-badge-color-mode accent
}

# has_color <picture> <x>,<y> <width>x<height> <#rrggbb>: whether that part has the color, in more than a few pixels.
has_color() {
	[ "$(gjs -m "${HERE}/count-color.js" "$@")" -gt 20 ] && echo true || echo false
}

# badge_colors <label> <color of both badges> <color they no longer have>
badge_colors() {
	local number x y picture="${REPLAY_DIR}/${1// /-}.png"
	perf_request "screenshot ${picture}" >/dev/null
	for number in 1 2; do
		read -r x y <<<"$(icon "${number}")"
		expect "$1: badge ${number} has the color" "true false" \
			"$(has_color "${picture}" "$((x - 6)),$((y - 36))" 36x36 "$2") $(has_color "${picture}" "$((x - 6)),$((y - 36))" 36x36 "$3")"
	done
}

# The first app gets its badge from a count it publishes, the second from a notification.
scenario_accent_color() {
	drive home
	gjs -m "${HERE}/notifier.js" tare-app-1.desktop tare-app-2.desktop &
	local notifier=$!
	sleep 10
	badge_colors "blue" '#3584e4' '#3a944a'
	gsettings set org.gnome.desktop.interface accent-color green
	sleep 1
	badge_colors "green" '#3a944a' '#3584e4'
	ext_set notification-badge-color '#9b30ff'
	ext_set notification-badge-color-mode custom
	sleep 1
	badge_colors "a color of its own" '#9b30ff' '#3a944a'
	gsettings set org.gnome.desktop.interface accent-color blue
	sleep 1
	badge_colors "a color of its own, accent changed" '#9b30ff' '#3584e4'
	kill "${notifier}" 2>/dev/null || true
	wait "${notifier}" 2>/dev/null || true
	sleep 1
}

settings_monitor_off() {
	WITH_PROBE=1
	MONITOR_COUNT=2
	stand_in_apps 3
	ext_set show-on-all-monitors true
}

# monitors <connector...>: the monitors that are on, from left to right. The first one is the primary.
monitors() {
	local args=(--logical-monitor --primary --monitor "$1")
	[ $# -lt 2 ] || args+=(--logical-monitor --monitor "$2" --right-of "$1")
	gdctl set "${args[@]}" >/dev/null
	sleep 3
}

# check_docks <label> <monitors>: whether each of these monitors has one dock, in its middle, and no
# other has one. The monitors are 1920 wide and side by side.
check_docks() {
	expect "$1: a dock in the middle of each monitor" "$2" \
		"$(state '.docks | sort_by(.monitor) | map(select((.background.cx - .monitor * 1920 - 960 | fabs) <= 2 | not) |= "\(.monitor) is off") | map(.monitor? // .) | join(" ")')"
	shot "${1// /-}"
}

# check_opens <label> <left edge of the monitor>: whether an app starts from the dock there.
check_opens() {
	local x y
	read -r x y <<<"$(icon 1)"
	drive home "move:$((x % 1920 + $2)),${y}" sleep:600 click:left sleep:2500
	expect "$1: the dock there starts an app" "true" "$(state '.windows | length == 1 and .[0].x >= '"$2"' and .[0].x < '"$(($2 + 1920))")"
	# Off the dock again, so that no icon is left zoomed.
	drive key:Alt_L+F4 sleep:1200 home sleep:800
}

scenario_monitor_off() {
	local order
	order=$(on_dock)
	check_docks "both on" "0 1"

	# A window on the monitor that goes.
	drive home move:2880,500 sleep:300
	open_window "perf a"
	sleep 2
	expect "the window is on the second monitor" "true" "$(state '.windows[0].x >= 1920')"
	monitors Meta-0
	check_docks "second off" "0"
	expect "second off: its window is on the other one" "true" "$(state '.windows[0] | .x >= 0 and .x < 1920')"
	close_windows
	sleep 1
	check_opens "second off" 0

	monitors Meta-0 Meta-1
	check_docks "second on again" "0 1"
	check_opens "second on again" 1920
	check_opens "second on again, first" 0

	monitors Meta-1
	check_docks "first off" "0"
	check_opens "first off" 0
	monitors Meta-0 Meta-1
	check_docks "first on again" "0 1"
	check_opens "first on again" 1920
	expect "the icons are as they were" "${order}" "$(on_dock)"
}

# A stand-in editor writes down which file it was asked to open.
settings_start_find() {
	local handler="${XDG_DATA_HOME}/tare-perf-open.sh"
	WITH_PROBE=1
	stand_in_apps 3
	gsettings set org.gnome.shell favorite-apps "['tare-app-1.desktop']"
	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	# shellcheck disable=SC2016
	printf '#!/bin/sh\necho "$1" >>"%s"\n' "${XDG_RUNTIME_DIR}/tare-perf-opened" >"${handler}"
	chmod +x "${handler}"
	printf '[Desktop Entry]\nType=Application\nName=Perf Editor\nExec=%s %%f\nMimeType=text/plain;\n' "${handler}" \
		>"${XDG_DATA_HOME}/applications/tare-perf-editor.desktop"
	printf '[Default Applications]\ntext/plain=tare-perf-editor.desktop\n' >"${XDG_CONFIG_HOME}/mimeapps.list"
	mkdir -p "${HOME}/Papers"
	printf 'plain words in a file\n' >"${HOME}/Papers/zebra-plan.txt"
}

opened_files() {
	paste -sd' ' "${XDG_RUNTIME_DIR}/tare-perf-opened" 2>/dev/null || true
}

scenario_start_find() {
	open_start_menu
	drive "type:stand-in 2" sleep:1500
	expect "app: it is the best match" "true" "$(on_screen 'Best match · App')"
	shot 1-app
	drive key:Return sleep:2500
	expect "app: Enter starts it" "Stand-in 2" "$(state '.windows | map(.title) | join(" ")')"
	expect "app: the menu closes" "false" "$(state '.open.start != null')"
	drive key:Alt_L+F4 sleep:1200

	open_start_menu
	drive type:zebra sleep:3000
	expect "file: it is found" "true" "$(on_screen 'zebra-plan.txt')"
	shot 2-file
	click_start_menu 'zebra-plan.txt'
	expect "file: a click opens it" "${HOME}/Papers/zebra-plan.txt" "$(opened_files)"
	expect "file: the menu closes" "false" "$(state '.open.start != null')"
	open_start_menu
	drive type:zebra sleep:2000 key:Return sleep:1500
	expect "file: so does Enter" "${HOME}/Papers/zebra-plan.txt ${HOME}/Papers/zebra-plan.txt" "$(opened_files)"

	open_start_menu
	drive "type:12*7" sleep:1500
	expect "sum: the result is shown" "84" "$(probe_value 'find 84' '[.found[] | select(.type | test("Label"))][0].text')"
	shot 3-sum
	drive key:Escape sleep:500 key:Escape sleep:800
	expect "Escape clears the search, then closes the menu" "false" "$(state '.open.start != null')"
}

scenario_settings() {
	local pair renders
	for pair in click-effect=magic-lamp context-menu-size=200 minimize-effect=snake window-effect-speed=400 \
		autohide-animation-speed=300 show-independent-in-overview=true show-panel-separator=false \
		panel-separator-width=2 panel-separator-height=50 panel-separator-color=#ff0000 panel-separator-opacity=40 \
		dock-padding=6 show-notification-badges=true notification-badge-color-mode=custom \
		notification-badge-color=#00ff00 show-apps-preview=true; do
		ext_set "${pair%%=*}" "${pair#*=}"
		sleep 0.2
	done
	sleep 1
	shot settings
	renders=$(perf_request snapshot | jq -r '.counters["dock.renders"] // 0')
	[ "${renders}" = 0 ] || die "the dock was rebuilt ${renders} times for settings that change no icon"
}

settings_zoom_replay() {
	WITH_PROBE=1
	ext_set hover-zoom true
	ext_set show-apps-preview true
}

# frames <name> <x0>,<y0> <x1>,<y1> <steps> <ms> <hold>
# Plays zoom frames as if the pointer went from one point to the other in <steps>
# frames <ms> apart and stayed for <hold> more, and saves what the dock showed after
# each one. The frames carry their own clock, so the numbers do not depend on how busy
# the machine is. The last frame is far from the dock; the pause lets it come to rest.
frames() {
	probe_request "frames ${REPLAY_DIR}/frames-$1.json $2 $3 $4 $5 $6"
	sleep 1.2
}

# pose <name>: saves what the dock shows now, as numbers and as a picture.
pose() {
	probe_request "scene ${REPLAY_DIR}/pose-$1.json"
	PERF_SHOTS="${REPLAY_DIR}" shot "pose-$1"
}

# The dock is about 580 pixels wide in the middle of the bottom edge, so x runs from before
# its first icon to after its last one. Poses use the real pointer and wait for the
# zoom and the preview to finish.
scenario_zoom_replay() {
	local style
	# A running app, so that one icon has an indicator under it.
	open_window "replay"
	drive home sleep:1500
	pose rest

	frames sweep 560,1045 1360,1045 80 16 30
	frames slow 700,1045 1200,1045 60 4 0
	frames fast 700,1045 1200,1045 10 50 20
	frames cross 960,1090 960,990 40 16 0
	drive move:900,1045 sleep:1500
	pose hover
	drive move:300,0 sleep:1500
	pose hover-end
	drive home sleep:1200

	for style in domino cylinder magnetic jelly coverflow; do
		ext_set hover-zoom-style "${style}"
		sleep 1
		frames "style-${style}" 560,1045 1360,1045 60 16 20
		drive move:900,1045 sleep:1500
		pose "style-${style}"
		drive home sleep:1200
	done
	ext_set hover-zoom-style fluid

	ext_set hover-zoom-width false
	sleep 1
	frames no-width 560,1045 1360,1045 60 16 20
	ext_set hover-zoom-width true
	ext_set hover-zoom false
	sleep 1
	frames no-zoom 560,1045 1360,1045 60 16 20
	ext_set hover-zoom true

	ext_set dock-position LEFT
	sleep 2
	frames left 40,150 40,930 80 16 20
	drive move:40,540 sleep:1500
	pose left
	drive home sleep:1200
	ext_set dock-position BOTTOM

	ext_set hybrid-panel-mode true
	ext_set dynamic-panel true
	sleep 2
	frames panel 560,1045 1360,1045 80 16 20
	drive move:780,1045 sleep:1500
	pose panel
	drive home sleep:1200
}

# ------------------------------------------------------------------------------
# Sampling
# ------------------------------------------------------------------------------

# Prints the value of "<key>: <value> ..." from a /proc file.
proc_field() {
	local key="$1" file="$2" name value _
	while read -r name value _; do
		if [ "${name}" = "${key}:" ]; then
			echo "${value}"
			return 0
		fi
	done <"${file}"
	echo 0
}

# CPU time of the whole process in milliseconds.
proc_cpu_ms() {
	local stat fields
	stat=$(<"/proc/${SHELL_PID}/stat")
	read -r -a fields <<<"${stat##*) }"
	echo $(((fields[11] + fields[12]) * 1000 / $(getconf CLK_TCK)))
}

# The JavaScript main loop runs on the main thread, so its voluntary context
# switches are a count of how often the shell woke up.
proc_wakeups() {
	proc_field voluntary_ctxt_switches "/proc/${SHELL_PID}/status"
}

proc_pss_kb() {
	proc_field Pss "/proc/${SHELL_PID}/smaps_rollup"
}

log_count() {
	grep -c -E "$1" "${PERF_WORK}/shell.log" || true
}

# criticals_count: the critical warnings in the log so far, without GNOME's own for a key press.
criticals_count() {
	grep -E "${GJS_CRITICAL}" "${PERF_WORK}/shell.log" | grep -c -v -E "${GNOME_AT_KEY_PRESS}" || true
}

# Saves a picture of the screen as <name>.png in the folder PERF_SHOTS names; does nothing without it.
shot() {
	[ -n "${PERF_SHOTS:-}" ] || return 0
	mkdir -p "${PERF_SHOTS}"
	[ "$(perf_request "screenshot ${PERF_SHOTS}/$1.png" | jq '.screenshot')" = "true" ] ||
		echo "    no picture saved for '$1'" >&2
}

# Asks the extension for its counters: "reset" starts a new window, "snapshot" reads it.
perf_request() {
	ask tare-dock-perf "$1"
}

# Asks the probe to write down what the dock shows.
probe_request() {
	probe_value "$1" empty
}

# probe_value <request> <jq filter>: asks the probe and prints that part of its answer.
probe_value() {
	local answer
	answer=$(ask tare-dock-probe "$1")
	[ "$(jq -r '.error // empty' <<<"${answer}")" = "" ] || die "the probe could not answer: $(jq -r '.error' <<<"${answer}")"
	jq -r "$2" <<<"${answer}"
}

# ask <folder> <command>: sends one request to the extension that watches
# $XDG_RUNTIME_DIR/<folder> and prints its answer.
ask() {
	local dir="${XDG_RUNTIME_DIR}/$1" command="$2" id="$$-${RANDOM}${RANDOM}" _
	printf '%s %s\n' "${id}" "${command}" >"${dir}/request"
	for _ in {1..50}; do
		if [ -f "${dir}/reply" ] && [ "$(jq -r '.id' "${dir}/reply" 2>/dev/null)" = "${id}" ]; then
			cat "${dir}/reply"
			return 0
		fi
		sleep 0.1
	done
	die "the extension did not answer; see ${PERF_WORK}/shell.log"
}

# ------------------------------------------------------------------------------
# The isolated session
# ------------------------------------------------------------------------------

stage_extension() {
	local target="$1" entry pattern skip
	mkdir -p "${target}"
	for entry in "${REPO}"/*; do
		skip=0
		for pattern in "${NOT_STAGED[@]}"; do
			# shellcheck disable=SC2254
			case "$(basename "${entry}")" in
			${pattern}) skip=1 ;;
			esac
		done
		[ "${skip}" -eq 1 ] || cp -R "${entry}" "${target}/"
	done
	glib-compile-schemas "${target}/schemas"
}

stop_shell() {
	close_windows
	if [ -n "${SHELL_PID}" ]; then
		kill "${SHELL_PID}" 2>/dev/null || true
		wait "${SHELL_PID}" 2>/dev/null || true
		SHELL_PID=""
	fi
}

start_shell() {
	local _ count monitors=() size="${MONITOR}"
	[ "${SCALE}" = 1 ] || size="$((${MONITOR%x*} * SCALE))x$((${MONITOR#*x} * SCALE))"
	for ((count = 0; count < MONITOR_COUNT; count++)); do
		monitors+=(--virtual-monitor "${size}")
	done
	gnome-shell --headless "${monitors[@]}" --wayland-display "${WAYLAND_NAME}" \
		>"${PERF_WORK}/shell.log" 2>&1 &
	SHELL_PID=$!

	if [ "${LATE_DOCK}" = 1 ]; then
		for _ in {1..150}; do
			! grep -q 'GNOME Shell started' "${PERF_WORK}/shell.log" || break
			sleep 0.05
		done
		gsettings set org.gnome.shell enabled-extensions "${ENABLED_EXTENSIONS}"
	fi

	for _ in {1..150}; do
		kill -0 "${SHELL_PID}" 2>/dev/null || die "GNOME Shell exited; see ${PERF_WORK}/shell.log"
		if grep -q 'GNOME Shell started' "${PERF_WORK}/shell.log" &&
			[ -d "${XDG_RUNTIME_DIR}/tare-dock-perf" ] &&
			{ [ "${WITH_PROBE}" != 1 ] || [ -d "${XDG_RUNTIME_DIR}/tare-dock-probe" ]; }; then
			return 0
		fi
		sleep 0.2
	done
	die "the extension did not start; see ${PERF_WORK}/shell.log"
}

# Runs inside the isolated D-Bus session that cmd_run sets up.
cmd_inside() {
	local scenario="$1" label="$2" out="$3"
	local fn="${scenario//-/_}"

	gsettings set org.gnome.shell disable-user-extensions false
	gsettings set org.gnome.shell welcome-dialog-last-shown-version '999'
	gsettings set org.gnome.desktop.session idle-delay 0
	# The driver parks the pointer in the top-left corner, which would open the overview.
	gsettings set org.gnome.desktop.interface enable-hot-corners false
	# The headless shell sees the drives mounted on this computer, and the dock
	# shows each as an icon ahead of the Trash. A run must not depend on what is
	# plugged in.
	ext_set show-mounts false
	if declare -F "settings_${fn}" >/dev/null; then
		"settings_${fn}"
	fi
	# Extra settings for a one-off variant of a scenario, as "key=value key=value".
	local pair
	for pair in ${PERF_SETTINGS:-}; do
		ext_set "${pair%%=*}" "${pair#*=}"
	done
	ENABLED_EXTENSIONS="'${UUID}'"
	[ "${WITH_BYSTANDER}" != 1 ] || ENABLED_EXTENSIONS="'${BYSTANDER_UUID}', ${ENABLED_EXTENSIONS}"
	[ "${WITH_PROBE}" != 1 ] || ENABLED_EXTENSIONS="${ENABLED_EXTENSIONS}, '${PROBE_UUID}'"
	ENABLED_EXTENSIONS="[${ENABLED_EXTENSIONS}]"
	if [ "${LATE_DOCK}" = 1 ]; then
		gsettings set org.gnome.shell enabled-extensions "[]"
	else
		gsettings set org.gnome.shell enabled-extensions "${ENABLED_EXTENSIONS}"
	fi
	if [ "${WITH_PROBE}" = 1 ]; then
		REPLAY_DIR="${out%.json}.replay"
		rm -rf "${REPLAY_DIR}"
		mkdir -p "${REPLAY_DIR}"
	fi

	trap stop_shell EXIT
	start_shell
	export WAYLAND_DISPLAY="${WAYLAND_NAME}" GDK_BACKEND=wayland
	if [ "${SCALE}" != 1 ]; then
		[ "${MONITOR_COUNT}" = 1 ] || die "PERF_SCALE works with one monitor only."
		gdctl set --logical-monitor --primary --scale "${SCALE}" --monitor Meta-0 >/dev/null
	fi

	# The shell starts in the overview; leave it and let the dock settle.
	[ "${LATE_DOCK}" = 1 ] || drive key:Escape
	sleep "${SETTLE_SECONDS}"

	local cpu_before wakeups_before pss_before errors_before warnings_before criticals_before started
	[ "${COUNT_FROM_START}" = 1 ] || perf_request reset >/dev/null
	cpu_before=$(proc_cpu_ms)
	wakeups_before=$(proc_wakeups)
	pss_before=$(proc_pss_kb)
	errors_before=$(log_count 'JS ERROR')
	warnings_before=$(log_count 'accounting')
	criticals_before=$(criticals_count)
	started=${EPOCHREALTIME/,/.}

	echo "--> Running scenario '${scenario}'..."
	"scenario_${fn}"

	shot end

	local seconds perf cpu wakeups pss errors warnings criticals_end criticals_shutdown
	seconds=$(jq -n --arg a "${started}" --arg b "${EPOCHREALTIME/,/.}" '($b | tonumber) - ($a | tonumber)')
	perf=$(perf_request snapshot)
	cpu=$(($(proc_cpu_ms) - cpu_before))
	wakeups=$(($(proc_wakeups) - wakeups_before))
	pss=$(proc_pss_kb)
	errors=$(($(log_count 'JS ERROR') - errors_before))
	warnings=$(($(log_count 'accounting') - warnings_before))
	criticals_end=$(criticals_count)

	# The shell is stopped before the result is written, so that what it logs on its way out
	# is counted too. A shell that shuts down does not disable its extensions first: it
	# destroys every actor, the dock's included, and the dock's own cleanup runs inside that.
	stop_shell
	criticals_shutdown=$(($(criticals_count) - criticals_end - $(log_count "${GNOME_WINDOW_AT_EXIT}")))

	# PERF_KEEP_LOG=<file> keeps the shell's log, which is otherwise deleted with the session.
	if [ -n "${PERF_KEEP_LOG:-}" ]; then
		cp "${PERF_WORK}/shell.log" "${PERF_KEEP_LOG}"
	fi

	jq -n \
		--arg scenario "${scenario}" \
		--arg label "${label}" \
		--arg commit "$(git -C "${REPO}" rev-parse HEAD 2>/dev/null || true)" \
		--arg shell "$(gnome-shell --version)" \
		--arg date "$(date -Is)" \
		--argjson seconds "${seconds}" \
		--argjson cpu "${cpu}" \
		--argjson wakeups "${wakeups}" \
		--argjson pss "${pss}" \
		--argjson pss_before "${pss_before}" \
		--argjson errors "${errors}" \
		--argjson warnings "${warnings}" \
		--argjson criticals "$((criticals_end - criticals_before))" \
		--argjson criticals_shutdown "${criticals_shutdown}" \
		--argjson clashes "$(log_count 'Overwriting existing binding')" \
		--argjson perf "${perf}" '
        def round2: (. * 100 | round) / 100;
        {
            scenario: $scenario, label: $label, commit: $commit, shell: $shell, date: $date,
            seconds: ($seconds | round2),
            process: {
                cpu_ms: $cpu,
                main_thread_wakeups: $wakeups,
                pss_kb: $pss,
                pss_growth_kb: ($pss - $pss_before)
            },
            log: {
                js_errors: $errors, gjs_criticals: $criticals,
                gjs_criticals_at_shutdown: $criticals_shutdown,
                wm_accounting_warnings: $warnings, keybinding_clashes: $clashes
            },
            counters: $perf.counters,
            timers: $perf.timers,
            gauges: $perf.gauges,
            per_call: (
                ($perf.timers | with_entries(
                    .key += " avg us"
                    | .value = (if .value.calls > 0 then (.value.totalUs / .value.calls | round2) else 0 end)))
                + ($perf.counters | with_entries(
                    select(.key | test("^[^>]+>[^>]+$"))
                    | (.key | split(">")) as [$section, $name]
                    | select(($perf.timers[$section].calls // 0) > 0)
                    | .key = "\($name) per \($section)"
                    | .value = (.value / $perf.timers[$section].calls | round2)))
            )
        }' >"${out}"

	[ "${WRONG_CHECKS}" -eq 0 ] || die "${WRONG_CHECKS} of the checks did not hold; they are marked WRONG above."
}

# ------------------------------------------------------------------------------
# Commands
# ------------------------------------------------------------------------------

# shellcheck disable=SC2016
FLATTEN='def flat: [paths(type == "number") as $p | { key: ($p | map(tostring) | join(" / ")), value: getpath($p) }];'

print_table() {
	if command -v column >/dev/null 2>&1; then
		column -t -s $'\t'
	else
		cat
	fi
}

cmd_list() {
	local entry
	for entry in "${SCENARIOS[@]}"; do
		printf '%s\t%s\n' "${entry%%:*}" "${entry#*:}"
	done | print_table
}

# clean_up <folder>: deletes a run's folder. A service of the session that has just ended may still
# hold a mount in it for a moment, which must not make a good run fail.
clean_up() {
	local _
	for _ in {1..10}; do
		! rm -rf "$1" 2>/dev/null || return 0
		sleep 0.5
	done
	echo "    could not delete $1" >&2
}

# hide_drives: prints the arguments for bwrap that put an empty folder over every trash folder outside
# the session, and over the places where drives are mounted. Without them, emptying the Trash in a
# session would also empty the trash folders on the drives of this computer.
hide_drives() {
	local mount folder
	for folder in /run/media /media /mnt; do
		[ ! -d "${folder}" ] || printf '%s\n' --tmpfs "$(readlink -f "${folder}")"
	done
	while read -r mount; do
		mount=$(printf '%b' "${mount}")
		case "${mount}" in
		/run/media/* | /media/* | /mnt/*) continue ;;
		esac
		for folder in "${mount%/}/.Trash" "${mount%/}/.Trash-$(id -u)"; do
			[ ! -d "${folder}" ] || printf '%s\n' --tmpfs "${folder}"
		done
	done < <(findmnt -rn -o TARGET)
}

cmd_run() {
	local scenario="${1:-}" label="${2:-}"
	[ -n "${scenario}" ] || die "which scenario? Try: $0 list"
	is_scenario "${scenario}" || die "unknown scenario '${scenario}'. Try: $0 list"
	require_tools
	[ -n "${label}" ] || label=$(default_label)

	local work out box=()
	if [ "${scenario}" = trash-empty ]; then
		command -v bwrap >/dev/null 2>&1 || die "bwrap is required for this scenario: it keeps the drives of this computer out of it."
		mapfile -t box < <(hide_drives)
		box=(bwrap --dev-bind / / "${box[@]}")
	fi
	work=$(mktemp -d "${TMPDIR:-/tmp}/tare-dock-perf.XXXXXX")
	# shellcheck disable=SC2064
	trap "clean_up '${work}'" EXIT
	mkdir -p "${work}/home" "${work}/config" "${work}/cache" "${work}/run" "${RESULTS_DIR}/${scenario}"
	chmod 700 "${work}/run"
	out="${RESULTS_DIR}/${scenario}/${label}.json"

	echo "--> Staging the working tree and starting an isolated headless GNOME Shell..."
	stage_extension "${work}/data/gnome-shell/extensions/${UUID}"
	cp -R "${HERE}/probe" "${work}/data/gnome-shell/extensions/${PROBE_UUID}"
	cp -R "${HERE}/bystander" "${work}/data/gnome-shell/extensions/${BYSTANDER_UUID}"

	if ! env -u WAYLAND_DISPLAY -u DISPLAY \
		HOME="${work}/home" \
		XDG_DATA_HOME="${work}/data" \
		XDG_CONFIG_HOME="${work}/config" \
		XDG_CACHE_HOME="${work}/cache" \
		XDG_RUNTIME_DIR="${work}/run" \
		TARE_DOCK_PERF=1 \
		PERF_WORK="${work}" \
		"${box[@]}" dbus-run-session -- "$0" __inside "${scenario}" "${label}" "${out}" 2>"${work}/session.log"; then
		echo "--- last lines of the shell log ---" >&2
		tail -n 20 "${work}/shell.log" >&2 || true
		# What the scenario itself gave as the reason.
		grep '^Error: ' "${work}/session.log" >&2 || true
		die "the scenario did not complete, or a check in it did not hold."
	fi

	echo "--> Saved ${out#"${REPO}"/}"
	jq -r "${FLATTEN}"' flat[] | [.key, .value] | @tsv' "${out}" | print_table
}

cmd_compare() {
	local scenario="${1:-}" before="${2:-}" after="${3:-}"
	[ -n "${after}" ] || die "usage: $0 compare <scenario> <before-label> <after-label>"
	local a="${RESULTS_DIR}/${scenario}/${before}.json" b="${RESULTS_DIR}/${scenario}/${after}.json"
	[ -f "${a}" ] || die "no result at ${a}"
	[ -f "${b}" ] || die "no result at ${b}"

	{
		printf 'metric\t%s\t%s\tchange\n' "${before}" "${after}"
		jq -rn --slurpfile a "${a}" --slurpfile b "${b}" "${FLATTEN}"'
            ($a[0] | flat) as $x | ($b[0] | flat) as $y
            | ($x | from_entries) as $before | ($y | from_entries) as $after
            | (($x + $y) | map(.key) | unique)[] as $key
            # A counter that is missing was never hit, which is a count of zero.
            | (if ($key | startswith("counters / ")) then 0 else "-" end) as $missing
            | ($before[$key] // $missing) as $was | ($after[$key] // $missing) as $now
            | [
                $key,
                $was,
                $now,
                (if ($was | type) == "number" and ($now | type) == "number" and $was != 0
                 then "\((($now - $was) / $was * 1000 | round) / 10)%"
                 else "" end)
              ] | @tsv'
	} | print_table
}

cmd_replay_diff() {
	local before="${1:-}" after="${2:-}"
	[ -n "${after}" ] || die "usage: $0 replay-diff <before-label> <after-label> [--values=N] [--pixels=N]"
	shift 2
	local a="${RESULTS_DIR}/zoom-replay/${before}.replay" b="${RESULTS_DIR}/zoom-replay/${after}.replay"
	[ -d "${a}" ] || die "no recording at ${a}"
	[ -d "${b}" ] || die "no recording at ${b}"
	gjs -m "${HERE}/replay-diff.js" "${a}" "${b}" "$@"
}

UUID=$(jq -r '.uuid' "${REPO}/metadata.json")
SCHEMA_ID=$(jq -r '."settings-schema"' "${REPO}/metadata.json")
EXT_DIR="${XDG_DATA_HOME:-}/gnome-shell/extensions/${UUID}"

ACTION="${1:-}"
shift || true

case "${ACTION}" in
list) cmd_list ;;
run) cmd_run "$@" ;;
compare) cmd_compare "$@" ;;
replay-diff) cmd_replay_diff "$@" ;;
__inside) cmd_inside "$@" ;;
*)
	echo "Usage: $0 list | run <scenario> [label] | compare <scenario> <before-label> <after-label> | replay-diff <before-label> <after-label>" >&2
	exit 1
	;;
esac
