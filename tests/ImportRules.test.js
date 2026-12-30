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


import { test, assertEqual, assertDeepEqual, assertTrue } from './lib/assert.js';
import { parseImports, findViolations } from './lib/importRules.js';

const NO_RULES = { shared: [], coreToUi: [], shellFree: [], onDemand: [] };

function graphOf(edges) {
    return new Map(Object.entries(edges));
}

test('parseImports reads default, named, multi-line, side-effect and re-export imports', () => {
    const source = [
        "import St from 'gi://St';",
        "import * as Main from 'resource:///org/gnome/shell/ui/main.js';",
        "import { a, b as c } from './A.js';",
        'import {',
        '    d,',
        '    e,',
        "} from '../B.js';",
        "import './C.js';",
        "export { f } from './D.js';",
        "export * from './E.js';",
    ].join('\n');
    assertDeepEqual(parseImports(source), [
        'gi://St', 'resource:///org/gnome/shell/ui/main.js', './A.js', '../B.js', './C.js', './D.js', './E.js',
    ]);
});

test('parseImports ignores strings that only look like imports', () => {
    const source = [
        "export const NAME = 'gi://Gtk';",
        "const text = 'import x from \"./Nope.js\"';",
        "    import('./Dynamic.js');",
        "// import y from './Commented.js';",
    ].join('\n');
    assertDeepEqual(parseImports(source), []);
});

test('a tree that keeps every rule has no violations', () => {
    const graph = graphOf({
        'prefs.js': ['gi://Adw', 'src/prefs/Page.js'],
        'src/prefs/Page.js': ['gi://Gtk?version=4.0', 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js', 'src/core/Paths.js'],
        'src/core/Paths.js': ['gi://GLib'],
        'extension.js': ['resource:///org/gnome/shell/extensions/extension.js', 'src/core/Thing.js'],
        'src/core/Thing.js': ['gi://St', 'src/core/Paths.js'],
        'src/ui/Dock.js': ['gi://Clutter', 'gi://GdkPixbuf', 'src/core/Thing.js', 'src/ui/Math.js'],
        'src/ui/Math.js': [],
    });
    const rules = { ...NO_RULES, shared: ['src/core/Paths.js'], shellFree: ['src/ui/Math.js'] };
    assertDeepEqual(findViolations(graph, rules), []);
});

test('the settings window may not load a file of the shell side', () => {
    const graph = graphOf({
        'src/prefs/Page.js': ['src/core/Thing.js'],
        'src/core/Thing.js': [],
    });
    const violations = findViolations(graph, NO_RULES);
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/prefs/Page.js') && violations[0].includes('src/core/Thing.js'));
});

test('the settings window may not load a shell library', () => {
    const graph = graphOf({
        'src/prefs/Page.js': ['gi://St'],
        'prefs.js': ['resource:///org/gnome/shell/ui/main.js'],
    });
    assertEqual(findViolations(graph, NO_RULES).length, 2);
});

test('the shell side may not load the settings window or its libraries', () => {
    const graph = graphOf({
        'src/prefs/Page.js': [],
        'src/core/A.js': ['gi://Gtk'],
        'src/ui/B.js': ['gi://Adw?version=1'],
        'src/ui/C.js': ['src/prefs/Page.js'],
        'extension.js': ['resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js'],
    });
    assertEqual(findViolations(graph, NO_RULES).length, 4);
});

test('a shared file may use only what both sides have', () => {
    const graph = graphOf({
        'src/core/Paths.js': ['gi://St', 'src/core/Other.js'],
        'src/core/Other.js': [],
    });
    const violations = findViolations(graph, { ...NO_RULES, shared: ['src/core/Paths.js'] });
    assertEqual(violations.length, 2);
});

test('core may not load ui, except for the listed imports', () => {
    const graph = graphOf({
        'src/core/A.js': ['src/ui/Old.js', 'src/ui/New.js'],
        'src/ui/Old.js': [],
        'src/ui/New.js': [],
    });
    const rules = { ...NO_RULES, coreToUi: ['src/core/A.js -> src/ui/Old.js'] };
    const violations = findViolations(graph, rules);
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/ui/New.js'));
});

test('a listed core to ui import that is gone must leave the list', () => {
    const graph = graphOf({ 'src/core/A.js': [] });
    const rules = { ...NO_RULES, coreToUi: ['src/core/A.js -> src/ui/Old.js'] };
    const violations = findViolations(graph, rules);
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/core/A.js -> src/ui/Old.js'));
});

test('a shell-free file may not reach a shell library, however far down', () => {
    const graph = graphOf({
        'src/ui/Math.js': ['src/core/Helper.js'],
        'src/core/Helper.js': ['gi://GLib', 'src/core/Deep.js'],
        'src/core/Deep.js': ['gi://Clutter'],
    });
    const violations = findViolations(graph, { ...NO_RULES, shellFree: ['src/ui/Math.js'] });
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/ui/Math.js -> src/core/Helper.js -> src/core/Deep.js'));
});

test('a shell-free file that does not exist is reported', () => {
    const violations = findViolations(graphOf({}), { ...NO_RULES, shellFree: ['src/ui/Gone.js'] });
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/ui/Gone.js'));
});

test('a file loaded only when needed may not be reached by a static import, however far down', () => {
    const graph = graphOf({
        'extension.js': ['src/ui/Dock.js'],
        'src/ui/Dock.js': ['src/ui/Helper.js'],
        'src/ui/Helper.js': ['src/ui/Menu.js'],
        'src/ui/Menu.js': [],
    });
    const violations = findViolations(graph, { ...NO_RULES, onDemand: ['src/ui/Menu.js'] });
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('extension.js -> src/ui/Dock.js -> src/ui/Helper.js -> src/ui/Menu.js'));
});

test('a file loaded only when needed that no static import reaches is fine', () => {
    const graph = graphOf({ 'extension.js': ['src/ui/Dock.js'], 'src/ui/Dock.js': [], 'src/ui/Menu.js': [] });
    assertDeepEqual(findViolations(graph, { ...NO_RULES, onDemand: ['src/ui/Menu.js'] }), []);
});

test('a file loaded only when needed that does not exist is reported', () => {
    const violations = findViolations(graphOf({ 'extension.js': [] }), { ...NO_RULES, onDemand: ['src/ui/Gone.js'] });
    assertEqual(violations.length, 1);
    assertTrue(violations[0].includes('src/ui/Gone.js'));
});
