#!/usr/bin/env bash
# Installs what "make check", "make test" and "make pack" need on an Ubuntu runner. CI and the release build both use this list.
# "make check" checks that it has a gir1.2 package for every library the tests load.
set -euo pipefail

packages=(
	appstream
	desktop-file-utils
	gettext
	gir1.2-gdkpixbuf-2.0
	gir1.2-soup-3.0
	gjs
	libglib2.0-bin
	shellcheck
	shfmt
	zip
)

sudo apt-get update
sudo apt-get install --yes --no-install-recommends "${packages[@]}"
