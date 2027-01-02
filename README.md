<div align="center">

<img src="media/tare-logo.svg" alt="Tare logo" width="160">

<h1>Tare Dock</h1>

<p>A dock for GNOME Shell, made to fit tare-OS.<br>
A fork of <a href="https://github.com/narkagni/dhruva"><b>Dhruva</b></a> by <a href="https://github.com/narkagni">NarkAgni</a>, with its performance and look adapted.</p>

<a href="https://github.com/tare-OS/tare-dock/releases"><img src="https://img.shields.io/badge/GNOME_Shell-51-4A86CF?style=flat-square&logo=gnome&logoColor=white" alt="GNOME Shell 51"></a>
<a href="https://github.com/tare-OS/tare-dock/releases"><img src="https://img.shields.io/github/v/release/tare-OS/tare-dock?style=flat-square" alt="Latest release"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL_v3_or_later-blue.svg?style=flat-square" alt="GPL-3.0-or-later license"></a>

<p>
<a href="#installation"><b>Install</b></a> &nbsp;·&nbsp;
<a href="#what-is-different-from-dhruva"><b>What is different</b></a> &nbsp;·&nbsp;
<a href="https://github.com/tare-OS/tare-dock/releases"><b>Releases</b></a> &nbsp;·&nbsp;
<a href="#credits"><b>Credits</b></a>
</p>

<img src="media/tare-dock.png" alt="Tare Dock with five apps, zoomed under the pointer, the Recycle Bin and the App Grid button" width="558">

</div>

> **Tare Dock is an unofficial fork of Dhruva, maintained on its own.** NarkAgni and Dhruva's contributors did not make it and do not support it. Please report problems with it <a href="https://github.com/tare-OS/tare-dock/issues">here</a>, not to Dhruva.
>
> The changes in Tare Dock were developed with the help of generative AI. See <a href="#use-of-ai">Use of AI</a>.

Tare Dock can be a floating dock, stretch edge to edge, or become a full panel that holds your workspaces, tray, Quick Settings and clock, all in one bar.

## What is different from Dhruva

Most of what this dock can do was built for Dhruva. Tare Dock keeps those features and changes three things to fit tare-OS:

- **Look:** a new install starts with the Tare preset: a blurred Dynamic Panel with a gentle hover zoom, window previews and the Music Pill. Icons stay sharp while they zoom, and a Menu Background slider keeps menus readable when blur is on. Dhruva's other presets are still there.
- **Performance:** the dock does less work while icons zoom, when windows open and close, and when notifications arrive. It wakes up less often when nothing is happening, and docks on several monitors share their music and file search work.
- **Settings:** Tare Dock has its own extension ID and settings, so it neither changes nor carries over your Dhruva settings.

The <a href="https://github.com/tare-OS/tare-dock/releases">releases page</a> lists what changed in each version.
<br>

## Features

<details>
<summary><b>Dock and layout</b></summary>
<br>

- Place it on any edge of the screen, on one monitor or on all of them.
- Floating dock, full width bar, or an independent dock with its own pinned apps and app grid.
- Themes, gradients, borders, and a Wallpaper Color theme that follows your light or dark style.
- Real blur behind the dock and its popups, without banding on dark wallpapers.
- Running indicators as dots, lines or Windows-style bars, with an optional coloured box behind running apps.
- Notification badges on app icons.

</details>

<details>
<summary><b>Panel mode</b></summary>
<br>

- Turns the dock into a panel that replaces the GNOME top bar.
- Workspace indicator, Quick Settings, date and tray applets live right in the bar.
- Dynamic Panel shrinks to fit its content and can sit at the start, centre or end of the edge.
- Apps that don't fit move into an overflow menu instead of squeezing the bar.
- Rearrange tray applets with <kbd>Ctrl</kbd> + drag, and choose how the date is written.
- Hover zoom works here too, and the Dynamic Panel grows with the zoom.

</details>

<details>
<summary><b>Start Menu</b></summary>
<br>

- In Panel and Dynamic Panel mode, the App Grid button opens Tare Dock's own start menu. Turn it off to get GNOME's app grid back.
- Pinned apps and folders, with pages when you pin more than 12. Drag to rearrange, and hold <kbd>Ctrl</kbd> while dropping one app on another to make a folder.
- Recent apps, and the files you worked on last with real previews of photos and code.
- Search apps, files and Settings panels, plus results from GNOME apps like Characters, Calendar and Contacts.
- Type a sum like `25*4` to get the answer, start with `>` to run a command in your terminal, or search the web.
- All Apps as an A–Z list or grid, with a letter bar to jump around.
- Works fully from the keyboard: arrow keys, <kbd>Tab</kbd>, <kbd>Enter</kbd>, and <kbd>Menu</kbd> or <kbd>Shift</kbd> + <kbd>F10</kbd> for right-click menus.
- Your profile, Settings, Lock and power options, including Switch User and Hibernate when your system supports them.

</details>

<details>
<summary><b>Hover zoom</b></summary>
<br>

- Six motions: Fluid, Domino, Cylinder, Magnetic, Jelly and Coverflow.
- Set the zoom, spread, lift and smoothness, and let neighbours slide apart to make room.
- With the spread at zero only the icon under the pointer grows.
- Tooltips and window previews follow the zoomed icon.

</details>

<details>
<summary><b>Window previews</b></summary>
<br>

- Live thumbnails of an app's windows when you hover its icon.
- Peek fades the other windows so you can see the one you're pointing at.
- A large preview for a closer look before you switch.

</details>

<details>
<summary><b>Folders</b></summary>
<br>

- Group apps by dragging one onto another with <kbd>Ctrl</kbd> held.
- Name folders and give them an emoji or your own image as an icon.

</details>

<details>
<summary><b>Music Pill</b></summary>
<br>

- Shows the song that's playing right in the dock, with its album art.
- Works with any player that supports media controls: Spotify, Rhythmbox, VLC, or a browser playing YouTube. It switches to whichever player starts playing.
- When a browser page withholds its Next action, the pill jumps to the end of the track so the player moves on. A switch turns this off.
- Synced lyrics on the pill, fetched from <a href="https://lrclib.net">LRCLIB</a>, with a switch to turn them off.
- Full lyrics in the player popup: the current line stays in the middle, and clicking a line jumps to that part of the song.
- Lyrics running early or late? Shift them by half a second at a time, and Tare Dock remembers it for that song.
- A player popup with a seek bar, shuffle and repeat, coloured from the album art.
- Choose what a click, middle click, right click or double click does.

</details>

<details>
<summary><b>Auto-hide</b></summary>
<br>

- Smart, Dodge Windows, Maximized, Always or Never.
- Leave a small strip of the dock on screen when it hides.
- Choose what happens over fullscreen apps and games: stay hidden, need a longer push, or show as usual.
- Apps that hide the pointer, like most games and video players, never bring the dock up by accident.
- [Tare Task Switcher](https://github.com/tare-OS/tare-task-switcher) can show or hide the dock while you switch windows.

</details>

<details>
<summary><b>Animations</b></summary>
<br>

- More than 20 click effects, from Bounce and Jelly to a 3D coin spin.
- Minimize effects: Magic Lamp, Snake, Vortex, Origami and Jelly.
- Icons slide into place when apps open and close.

</details>

<details>
<summary><b>Modules and shortcuts</b></summary>
<br>

- App Grid button, clock, Recycle Bin, Show Desktop, Home and other folders, and mounted drives.
- Right-click a drive to eject, unmount or format it, or the Recycle Bin to empty it or change its settings. Drives, folders and the Recycle Bin also have Properties.
- <kbd>Super</kbd> + <kbd>1</kbd>–<kbd>9</kbd> opens the first nine apps on the dock.
- Scroll on the dock to switch workspaces, or on an icon to cycle through its windows.
- Open a new window with <kbd>Ctrl</kbd> + click or middle click.
- Close the windows of an app with a middle click, if you switch that on.
- Drag apps from the app grid straight onto the dock.
- Logging in takes you to the desktop. To start in GNOME's overview, turn on Show Overview at Login on the Behavior page.

</details>

<details>
<summary><b>Settings</b></summary>
<br>

- Presets set up a whole style in one click: Tare (the default), Fresh Start, GNOME Classic+, macOS Dock, Windows 11 Taskbar, Classic Taskbar, Floating Island, Ubuntu Dock, Minimal and Showcase. Your pinned apps and folders stay as they are.
- Search any setting from the top of the preferences window.
- Import and export your setup as a profile.
- Settings you never changed keep working the same way after an update.

</details>
<br>

## Installation

Tare Dock is not on extensions.gnome.org. The Dhruva page there installs the original dock, not this one.

### Before you install

Please read and understand what Tare Dock changes before you install it. The changes were written with generative AI and have been tested on few machines. Tare Dock runs inside GNOME Shell, the program that draws your desktop, so a fault in it can disturb your whole session.

The <a href="https://github.com/tare-OS/tare-dock/releases">releases page</a> lists what changed in each version, and the <a href="https://github.com/tare-OS/tare-dock/commits/main">commits</a> say what each change does and why. If the desktop misbehaves after you turn Tare Dock on, turn it off from a terminal:

```bash
gnome-extensions disable tare-dock@tare-os
```

### From a release (recommended)

1. Download `tare-dock@tare-os.zip` from the <a href="https://github.com/tare-OS/tare-dock/releases"><b>latest release</b></a>.
2. Install it from the folder you saved it in:

```bash
gnome-extensions install --force tare-dock@tare-os.zip
```

### From the source code

Use this to try the latest code before it is released.

```bash
git clone https://github.com/tare-OS/tare-dock.git
cd tare-dock
make install
```

After either way, log out and log back in so GNOME Shell picks up the extension, and enable it:

```bash
gnome-extensions enable tare-dock@tare-os
```

<details>
<summary><b>Update an install from the source code</b></summary>
<br>

```bash
cd tare-dock
git pull
make install
```

Log out and back in afterwards so the new version loads.

</details>

<details>
<summary><b>Uninstall</b></summary>
<br>

```bash
gnome-extensions uninstall tare-dock@tare-os
```

To also remove all of Tare Dock's settings:

```bash
dconf reset -f /org/gnome/shell/extensions/tare-dock/
```

</details>

<details>
<summary><b>Something not working?</b></summary>
<br>

- Turn off other dock extensions, like Dhruva, Ubuntu Dock or Dash to Dock. Two docks fight over the same space.
- Extensions that change the top bar clock or date can show a second clock in Panel mode.
- To see what went wrong, follow the log while you make it happen again:

```bash
journalctl -f -o cat /usr/bin/gnome-shell
```

</details>
<br>

## Reporting problems

Please report problems with Tare Dock, and ask about it, in its <a href="https://github.com/tare-OS/tare-dock/issues">issue tracker</a>. Please don't take them to <a href="https://github.com/narkagni/dhruva">Dhruva</a>: its authors have nothing to do with Tare Dock.

Say which GNOME Shell you have (`gnome-shell --version`), which mode the dock is in and which other extensions are on. The shell's log helps. Run this after the problem happened:

```bash
journalctl -b -o cat /usr/bin/gnome-shell
```

### Security problems

Please don't report a security problem in a public issue. Use GitHub's <a href="https://github.com/tare-OS/tare-dock/security/advisories/new">private vulnerability reporting</a>, so that only the maintainer sees the report until a fixed release is out. Say what the problem is and what it lets someone do, which version has it, and how to make it happen.

## Memory

Tare Dock runs inside GNOME Shell, so the memory it uses is part of the shell's. This is what turning it on added, in three runs each:

| | JavaScript memory | Private memory |
| --- | --- | --- |
| GNOME Shell with no extensions | 9.2 MB | 117 MB |
| Tare Dock adds | 2.2 MB | 5.7 to 6.7 MB |
| Tare Dock and <a href="https://github.com/mordilloSan/tare-topbar">Tare Topbar</a> together add | 3.1 to 3.2 MB | 6.7 to 8.3 MB |

Open windows, running apps, a song with its cover and the start menu add to it.

How it was measured: on 2026-12-25, at commit `f6c2214`, with GNOME Shell 51.0 and GJS 1.90.1, in a headless session of 1280 by 720 with the settings of a fresh install and no windows. JavaScript memory is what GJS reports for the shell (`System.dumpMemoryInfo`: its heap and what it allocated for it); private memory is `Private_Clean` plus `Private_Dirty` in `/proc/PID/smaps_rollup`. Both were read after a garbage collection, before the extension was turned on and 20 seconds after. Pictures kept on the graphics card are not counted. To measure what one change costs, see [tools](tools/README.md).

## Development

Everything is done with `make` from the project folder:

| Command | What it does |
| --- | --- |
| `make build` | Collect the files that ship in `build/` and compile the translations |
| `make install` | Install your local copy into GNOME Shell |
| `make check` | Check that the build runner has every library the tests load, that no file imports across a boundary, that the code asks the dock's state only for fields it has, that the schemas, the translations, the store's description and the launcher are valid, and that the shell scripts pass ShellCheck and shfmt |
| `make test` | Run the unit tests |
| `make pack` | Run the checks and the tests, then build the extension zip in `build/` |
| `make mergepo` | Update the translations in `po/` from the source |
| `make uninstall` | Remove the local install |
| `make clean` | Remove build files |
| `make help` | List these commands |

Each command prints a `✓` or `✗` for every step it runs. The tests name only the ones that fail. To also see the commands behind the steps and the name of every test, add `V=1`, as in `make V=1 test`.

ESLint checks the JavaScript code and runs apart from `make`, because it needs Node.js: run `npm ci` once, then `npx eslint extension.js prefs.js src tests tools`.

`data` has what Tare Store shows about the dock and a launcher that opens its settings, and `icons/logo.svg` is its icon. They ship in the zip, and Tare's package installs them.

Releases are not made from here: merging a `dev/vX.Y.Z` pull request into `main` builds the zip and publishes the release on GitHub.

To measure what a change costs in CPU, memory and redraws, and to check that the hover zoom still looks the same after one, see [tools](tools/README.md).

The translations are in `po/`, one file for each of the 38 languages. Many of them were made by a machine and carry the comment `Machine translation, not reviewed.`: when you correct one, remove its comment. The texts that GNOME already had were written by its translators, and their comment names where they come from.

After you change a text in the source, run `make mergepo`. It needs `xgettext` and `msgmerge`, both in the `gettext` package. It writes the template `po/tare-dock@tare-os.pot` again and brings every `po/<language>.po` in line with it. A text that changed has to be translated again.

<details>
<summary><b>Unit tests</b></summary>
<br>

The tests live in `tests/` and run with `gjs`, which comes with GNOME. No GNOME Shell session is needed:

```bash
make test
```

`pack` runs `make check` and the tests first, and stops if either fails. Releases are built with `pack`, so a broken build never gets published. The `tests/` folder stays in the repository and is never put in the extension zip.

To add a test, create a `tests/Something.test.js` file and import it in `tests/run.js`. Tests can only load files that don't import GNOME Shell libraries like `St`, `Clutter`, `Meta` or `Shell`, which is why pure logic lives in its own files, such as `src/core/Color.js` and `src/ui/dock/LaunchMatcher.js`. If a test loads a new library, add its `gir1.2-` package to `.github/scripts/install-build-tools.sh`. `make check` tells you when one is missing.

The numbers of the hover zoom are kept in `tests/fixtures/magnifier-scenes.json`, one set for each case in `tests/lib/sceneCases.js`. A test fails when one of them changes. When the change is meant, write them anew with `gjs -m tests/update-scene-fixture.js`.

`make check` also checks which file imports which. The dock and the settings window are two programs: a file of one may not load the other's files or libraries, apart from the few files listed as shared. `src/core` may not import from `src/ui`, and the files listed as free of GNOME Shell may not reach a shell library through anything they import. The lists are in `tests/lint-imports.js`.

What a dock remembers between frames (where the pointer is, what the hover zoom and the preview are doing, whether a drag is going on) is one object for each dock, in `src/core/DockState.js`, and not fields on the dock's actor. Get it with `dockState(actor)`. A new field must be added to the list in that file: the object refuses a write to any other name, and `make check` reports a name that is only read.

</details>
<br>

## Use of AI

AI tools are used to develop Tare Dock. They help write its code, tests and documentation, and they made many of its translations. Those translations carry the comment `Machine translation, not reviewed.` in `po/` until a person corrects them.

Some projects do not accept work made with AI. So please don't take Tare Dock's code, its fixes or its analysis to Dhruva as they are. If something here is useful to Dhruva, check it yourself and write it up in your own words.

## Maintainers

Tare Dock is maintained by <a href="https://github.com/mordilloSan">@mordilloSan</a>. NarkAgni and Dhruva's contributors are not involved in it.

## Credits

Tare Dock is based on <a href="https://github.com/narkagni/dhruva">Dhruva</a>, created by <a href="https://github.com/narkagni">NarkAgni</a> and its contributors.

Part of the translations comes from GNOME's own apps, written by the <a href="https://l10n.gnome.org">GNOME translation teams</a>.

Tare Dock is maintained separately and built specifically for tare-OS, so it is not published on extensions.gnome.org.

<div align="center">
<sub>Released under the <a href="LICENSE">GNU General Public License</a>, version 3 or any later version</sub>
</div>
