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
 * A stand-in media player for the measuring scenarios. It appears on the
 * session bus as an MPRIS player, plays for a while, pauses for a while, then
 * leaves. It has no cover art unless a folder for covers is given: then every
 * second brings a new song with a cover of its own, 640 px like the ones the
 * streaming services send. Nothing is fetched from the network.
 *
 *   gjs -m player.js <playing-seconds> <paused-seconds> [title] [cover-folder] [--tracks=LIST]
 *
 * LIST is "title|cover address|milliseconds" for each song, separated by commas: the songs are
 * played in that order for that long, and the last one stays. See coverServer.js for the addresses.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';


const BUS_NAME = 'org.mpris.MediaPlayer2.tareperf';
const OBJECT_PATH = '/org/mpris/MediaPlayer2';
const COVER_PX = 640;
const TRACK_LENGTH_US = 240 * 1000 * 1000;

const ROOT_XML = `<node><interface name="org.mpris.MediaPlayer2">
  <method name="Raise"/>
  <method name="Quit"/>
  <property name="Identity" type="s" access="read"/>
  <property name="DesktopEntry" type="s" access="read"/>
  <property name="CanRaise" type="b" access="read"/>
  <property name="CanQuit" type="b" access="read"/>
</interface></node>`;

const PLAYER_XML = `<node><interface name="org.mpris.MediaPlayer2.Player">
  <method name="Play"/>
  <method name="Pause"/>
  <method name="PlayPause"/>
  <method name="Stop"/>
  <method name="Next"/>
  <method name="Previous"/>
  <method name="Seek"><arg type="x" direction="in"/></method>
  <signal name="Seeked"><arg type="x"/></signal>
  <property name="PlaybackStatus" type="s" access="read"/>
  <property name="Metadata" type="a{sv}" access="read"/>
  <property name="Position" type="x" access="read"/>
  <property name="Volume" type="d" access="readwrite"/>
  <property name="CanPlay" type="b" access="read"/>
  <property name="CanPause" type="b" access="read"/>
  <property name="CanSeek" type="b" access="read"/>
  <property name="CanGoNext" type="b" access="read"/>
  <property name="CanGoPrevious" type="b" access="read"/>
  <property name="CanControl" type="b" access="read"/>
</interface></node>`;

const given = ARGV.filter(arg => !arg.startsWith('--'));
const [playingSeconds, pausedSeconds] = given.slice(0, 2).map(Number);
const title = given[2] || 'Perf Track';
const coverDir = given[3] || '';
const tracks = (ARGV.find(arg => arg.startsWith('--tracks='))?.slice('--tracks='.length).split(',') ?? [])
    .map(track => track.split('|'));
if (!(playingSeconds >= 0) || !(pausedSeconds >= 0)) {
    printerr('usage: gjs -m player.js <playing-seconds> <paused-seconds> [title] [cover-folder]');
    imports.system.exit(1);
}

const loop = new GLib.MainLoop(null, false);
let status = 'Playing';
let song = 1;
let positionUs = 0;
let positionAt = GLib.get_monotonic_time();

// The cover of the current song; it is made the first time, unless the folder already has it.
function coverFields() {
    if (tracks.length > 0) return { 'mpris:artUrl': new GLib.Variant('s', tracks[song - 1][1]) };
    if (!coverDir) return {};
    const path = GLib.build_filenamev([coverDir, `${song}.png`]);
    if (!GLib.file_test(path, GLib.FileTest.EXISTS)) {
        const cover = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, COVER_PX, COVER_PX);
        cover.fill(((song * 0x3b5d79) % 0x1000000) * 0x100 + 0xff);
        cover.savev(path, 'png', [], []);
    }
    return { 'mpris:artUrl': new GLib.Variant('s', Gio.File.new_for_path(path).get_uri()) };
}

const root = {
    Raise() { },
    Quit() { },
    Identity: 'Perf Player',
    DesktopEntry: '',
    CanRaise: false,
    CanQuit: false,
};

const player = {
    Play() { },
    Pause() { },
    PlayPause() { },
    Stop() { },
    Next() { },
    Previous() { },
    Seek() { },
    get PlaybackStatus() {
        return status;
    },
    get Metadata() {
        const listed = tracks[song - 1]?.[0];
        return {
            'mpris:trackid': new GLib.Variant('o', `/org/mpris/MediaPlayer2/Track/${listed ? song : 1}`),
            'mpris:length': new GLib.Variant('x', TRACK_LENGTH_US),
            'xesam:title': new GLib.Variant('s', listed ?? (coverDir ? `${title} ${song}` : title)),
            ...coverFields(),
            'xesam:artist': new GLib.Variant('as', ['Perf Artist']),
            'xesam:album': new GLib.Variant('s', 'Perf Album'),
        };
    },
    get Position() {
        return status === 'Playing' ? positionUs + (GLib.get_monotonic_time() - positionAt) : positionUs;
    },
    Volume: 0.5,
    CanPlay: true,
    CanPause: true,
    CanSeek: true,
    CanGoNext: false,
    CanGoPrevious: false,
    CanControl: true,
};

const rootExport = Gio.DBusExportedObject.wrapJSObject(ROOT_XML, root);
const playerExport = Gio.DBusExportedObject.wrapJSObject(PLAYER_XML, player);

Gio.bus_own_name(Gio.BusType.SESSION, BUS_NAME, Gio.BusNameOwnerFlags.NONE,
    connection => {
        rootExport.export(connection, OBJECT_PATH);
        playerExport.export(connection, OBJECT_PATH);
    },
    null,
    () => loop.quit());

if (coverDir) {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        if (status !== 'Playing') return GLib.SOURCE_REMOVE;
        song++;
        playerExport.emit_property_changed('Metadata', new GLib.Variant('a{sv}', player.Metadata));
        return GLib.SOURCE_CONTINUE;
    });
}

function playNextTrack() {
    if (song >= tracks.length) return;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, Number(tracks[song - 1][2]), () => {
        song++;
        playerExport.emit_property_changed('Metadata', new GLib.Variant('a{sv}', player.Metadata));
        playNextTrack();
        return GLib.SOURCE_REMOVE;
    });
}
playNextTrack();

GLib.timeout_add(GLib.PRIORITY_DEFAULT, playingSeconds * 1000, () => {
    positionUs = player.Position;
    positionAt = GLib.get_monotonic_time();
    status = 'Paused';
    playerExport.emit_property_changed('PlaybackStatus', new GLib.Variant('s', status));
    playerExport.flush();

    GLib.timeout_add(GLib.PRIORITY_DEFAULT, pausedSeconds * 1000, () => {
        loop.quit();
        return GLib.SOURCE_REMOVE;
    });
    return GLib.SOURCE_REMOVE;
});

loop.run();
