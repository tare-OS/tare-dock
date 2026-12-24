#!/usr/bin/env bash
# Writes a release version into metadata.json, so that a build carries the version of its release tag.
# The source tree keeps a placeholder: nothing is bumped by hand for a release.
#
# Usage: stamp-version.sh v1.2.3
set -euo pipefail

tag=${1:-}
if [[ ! $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.-]+)?$ ]]; then
	echo "ERROR: expected a version like v1.2.3, got '$tag'." >&2
	exit 1
fi
[[ -f metadata.json ]] || {
	echo 'ERROR: metadata.json not found. Run this from the extension root.' >&2
	exit 1
}

version=${tag#v}
stamped=$(jq --ascii-output --indent 2 --arg version "$version" '."version-name" = $version' metadata.json)
printf '%s\n' "$stamped" >metadata.json
echo "OK: metadata.json now says version $version."
