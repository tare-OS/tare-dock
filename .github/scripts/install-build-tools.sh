#!/usr/bin/env bash
# Installs what "make pack" needs on an Ubuntu runner. CI and the release build both use this list.
# "make lint" checks that it has a gir1.2 package for every library the tests load.
set -euo pipefail

packages=(
	appstream
	desktop-file-utils
	gettext
	gir1.2-gdkpixbuf-2.0
	gir1.2-soup-3.0
	gjs
	libglib2.0-bin
	zip
)

sudo apt-get update
sudo apt-get install --yes --no-install-recommends "${packages[@]}"
