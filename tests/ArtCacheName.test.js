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


import { test, assertEqual, assertTrue } from './lib/assert.js';
import { artCacheFileName } from '../src/ui/modules/music/ArtCacheName.js';


test('artCacheFileName: covers that differ only in the video id get different files', () => {
    const first = artCacheFileName('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    const second = artCacheFileName('https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg');
    assertTrue(first !== second, `${first} vs ${second}:`);
});

test('artCacheFileName: the same URL always gets the same file', () => {
    const url = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
    assertEqual(artCacheFileName(url), artCacheFileName(url));
});

test('artCacheFileName: the query string is part of the identity', () => {
    const small = artCacheFileName('https://example.org/cover?id=1&size=64');
    const large = artCacheFileName('https://example.org/cover?id=1&size=640');
    assertTrue(small !== large, `${small} vs ${large}:`);
});

test('artCacheFileName: a URL without a usable last segment still gets a stable file', () => {
    for (const url of ['https://example.org/covers/42/', 'https://example.org/a', 'https://example.org/covers/7/?v=2']) {
        const first = artCacheFileName(url);
        for (let i = 0; i < 20; i++) assertEqual(artCacheFileName(url), first, `${url}:`);
    }
});

test('artCacheFileName: URLs that end in a slash do not share a file', () => {
    const first = artCacheFileName('https://example.org/covers/42/');
    const second = artCacheFileName('https://example.org/covers/43/');
    assertTrue(first !== second, `${first} vs ${second}:`);
});

test('artCacheFileName: the name is a plain .jpg file name whatever the URL holds', () => {
    const urls = [
        'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        'https://example.org/../../etc/passwd',
        'https://example.org/a b/ç%20ö/..?x=/&y=\\#frag',
        `https://example.org/${'x'.repeat(4000)}.png`,
        'https://example.org/',
    ];
    for (const url of urls) {
        const name = artCacheFileName(url);
        assertTrue(/^[a-z0-9]+\.jpg$/.test(name), `${name}: only letters, digits and the .jpg ending:`);
        assertTrue(name.length <= 100, `${name}: short enough for any file system:`);
    }
});
