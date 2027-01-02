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

import { test, assertEqual, assertTrue, assertFalse, assertDeepEqual } from './lib/assert.js';
import { lyricsQueries, titlesMatch, pickSong, cacheKey } from '../src/ui/modules/music/LyricsQuery.js';


test('lyricsQueries: a plain track keeps its title and artist', () => {
    assertDeepEqual(lyricsQueries('Anti-Hero', 'Taylor Swift, Bleachers'), [{ title: 'Anti-Hero', artist: 'Taylor Swift' }]);
});

test('lyricsQueries: a player suffix is tried as a suffix first', () => {
    assertDeepEqual(lyricsQueries('Heroes - 2017 Remaster', 'David Bowie'), [
        { title: 'Heroes', artist: 'David Bowie' },
        { title: '2017 Remaster', artist: 'Heroes' },
    ]);
});

test('lyricsQueries: a video title led by the channel\'s artist is read as artist - song', () => {
    assertDeepEqual(lyricsQueries('ヨルシカ - ただ君に晴れ (MUSIC VIDEO)', 'ヨルシカ / n-buna Official')[0],
        { title: 'ただ君に晴れ', artist: 'ヨルシカ' });
});

test('lyricsQueries: a quoted song name wins over the words around it', () => {
    assertDeepEqual(lyricsQueries('ヨルシカ - LIVE「レプリカント」', 'ヨルシカ / n-buna Official')[0],
        { title: 'レプリカント', artist: 'ヨルシカ' });
    assertDeepEqual(lyricsQueries('ヨルシカ「春泥棒」OFFICIAL VIDEO', 'ヨルシカ / n-buna Official')[0],
        { title: '春泥棒', artist: 'ヨルシカ' });
});

test('lyricsQueries: an artist written differently from the channel is still tried', () => {
    const queries = lyricsQueries('Yorushika - Thought Crime (OFFICIAL VIDEO)', 'ヨルシカ / n-buna Official');
    assertDeepEqual(queries[1], { title: 'Thought Crime', artist: 'Yorushika' });
});

test('titlesMatch: rejects another song by the same artist', () => {
    assertTrue(titlesMatch('レプリカント', 'レプリカント'));
    assertTrue(titlesMatch('Heroes (2017 Remaster)', 'heroes'));
    assertFalse(titlesMatch('風を食む', 'ヨルシカ'));
    assertFalse(titlesMatch('', 'ヨルシカ'));
});

test('cacheKey: two videos of one channel do not share a key', () => {
    const artist = 'ヨルシカ / n-buna Official';
    assertFalse(cacheKey('ヨルシカ - LIVE「レプリカント」', artist) === cacheKey('ヨルシカ - ただ君に晴れ', artist));
    assertEqual(cacheKey(' Heroes ', 'David Bowie, Queen'), 'heroes::david bowie');
});


const song = (trackName, artistName, duration, lyrics = { syncedLyrics: 'x' }) => ({ trackName, artistName, duration, ...lyrics });

test('pickSong: a film or a series without an artist gets no lyrics', () => {
    const found = [song('Kaam 25 (From the Netflix Series)', 'DIVINE', 214), song('Netflix', 'Someone', 180)];
    assertEqual(pickSong(found, { title: 'Netflix', artist: '' }, 5400), null, 'another length');
    assertEqual(pickSong(found, { title: 'Netflix', artist: '' }, 0), null, 'no length to go by');
});

test('pickSong: the same title by someone else is another song', () => {
    const other = song('Hello', 'Lionel Richie', 250);
    const right = song('Hello', 'Adele', 295);
    assertEqual(pickSong([other], { title: 'Hello', artist: 'Adele' }, 295), null, 'only the other one');
    assertEqual(pickSong([other, right], { title: 'Hello', artist: 'Adele' }, 295), right, 'both');
});

test('pickSong: the length tells when the artist is written another way', () => {
    const found = song('Thought Crime', 'ヨルシカ', 240);
    assertEqual(pickSong([found], { title: 'Thought Crime', artist: 'Yorushika' }, 241), found);
});

test('pickSong: timed lyrics come first, then the same length', () => {
    const plain = song('Heroes', 'David Bowie', 371, { plainLyrics: 'x' });
    const live = song('Heroes', 'David Bowie', 400);
    const album = song('Heroes', 'David Bowie', 370);
    const wanted = { title: 'Heroes', artist: 'David Bowie' };
    assertEqual(pickSong([plain, live, album], wanted, 371), album, 'same length');
    assertEqual(pickSong([plain, live], wanted, 371), live, 'another length, but timed');
    assertEqual(pickSong([plain], wanted, 371), plain, 'plain ones are better than none');
    assertEqual(pickSong([song('Heroes', 'David Bowie', 371, {})], wanted, 371), null, 'no lyrics at all');
});
