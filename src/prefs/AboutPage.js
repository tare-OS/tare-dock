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


import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import { gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';


export function buildAboutPage(prefs, window) {
    const page = new Adw.PreferencesPage({
        title: _('About'),
        icon_name: 'help-about-symbolic'
    });
    window.add(page);

    buildAboutHero(prefs, page);
    buildAboutLinks(page, window);
    buildAboutAuthor(prefs, page);
}

function buildAboutHero(prefs, page) {
    const group = new Adw.PreferencesGroup();
    page.add(group);

    const heroBox = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 12,
        halign: Gtk.Align.CENTER,
        margin_top: 24,
        margin_bottom: 12
    });

    const logo = Gtk.Image.new_from_file(`${prefs.path}/icons/logo.svg`);
    logo.set_pixel_size(128);
    heroBox.append(logo);

    heroBox.append(new Gtk.Label({
        label: '<span size="xx-large" weight="bold">Tare Dock</span>',
        use_markup: true,
        margin_top: 8
    }));
    heroBox.append(new Gtk.Label({
        label: _('A beautifully crafted, highly customisable dock for GNOME Shell'),
        wrap: true,
        justify: Gtk.Justification.CENTER,
        css_classes: ['dim-label'],
        margin_bottom: 4
    }));
    heroBox.append(new Gtk.Label({
        label: `Version ${prefs.metadata['version-name']}  •  GPL-3.0`,
        css_classes: ['dim-label', 'caption']
    }));

    const row = new Adw.ActionRow();
    row.set_child(heroBox);
    group.add(row);
}

function buildAboutLinks(page, window) {
    const group = new Adw.PreferencesGroup({
        title: _('Links')
    });
    page.add(group);

    const addLink = (title, subtitle, icon, url) => {
        const row = new Adw.ActionRow({
            title,
            subtitle,
            icon_name: icon,
            activatable: true
        });
        row.add_suffix(new Gtk.Image({
            icon_name: 'adw-external-link-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['dim-label']
        }));

        row.connect('activated', () => {
            Gio.AppInfo.launch_default_for_uri(url, window.get_display().get_app_launch_context());
        });
        group.add(row);
    };

    addLink(_('GitHub Repository'), 'github.com/tare-OS/tare-dock', 'system-software-install-symbolic', 'https://github.com/tare-OS/tare-dock');
    addLink(_('Based on Dhruva'), 'github.com/narkagni/dhruva', 'folder-publicshare-symbolic', 'https://github.com/narkagni/dhruva');
}

function buildAboutAuthor(prefs, page) {
    const group = new Adw.PreferencesGroup({
        title: _('Credits')
    });
    page.add(group);
    group.add(new Adw.ActionRow({
        title: 'Narkagni',
        subtitle: _('Author of Dhruva, the dock this one is built on'),
        icon_name: 'avatar-default-symbolic'
    }));

    group.add(new Adw.ActionRow({
        title: _('Features'),
        subtitle: _('Per-app running indicators · Hover zoom magnification · Window minimize effects (Magic Lamp, Snake, Vortex &amp; more) · Icon click animations (Bounce, Jelly, Heartbeat &amp; 20+ styles) · Intelligent auto-hide with edge pressure reveal · Chameleon theme (wallpaper colour matching) · Full-width dock mode · Multi-monitor support · Custom folders, Trash, Desktop button &amp; App Grid · Workspace isolation · Aero Peek window previews · Lock icons to prevent accidental reorder'),
        icon_name: 'starred-symbolic'
    }));

    group.add(new Adw.ActionRow({
        title: _('Disclaimer'),
        subtitle: _('Tare Dock is an independent open-source project.'),
        icon_name: 'dialog-information-symbolic'
    }));
}
