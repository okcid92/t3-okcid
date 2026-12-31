#!/usr/bin/env bash
# Linux: build T3 Okcid from the official .deb and an already built interface.
# Usage: okcid/build-linux.sh <official .deb> <web dist dir> <new output dir>
set -euo pipefail
deb="$(realpath "$1")"; client="$(realpath "$2")"; out="$3"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ "v$(dpkg-deb -f "$deb" Version)" == "$(cat "$here/BASE")" ]] || { echo "the .deb is not $(cat "$here/BASE")" >&2; exit 1; }
[[ -f "$client/index.html" ]] || { echo "no interface in $client" >&2; exit 1; }
[[ ! -e "$out" ]] || { echo "$out already exists" >&2; exit 1; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
dpkg-deb -x "$deb" "$work"
app="$work/opt/T3 Code (Beta)"; res="$app/resources"
(cd "$work" && ${ASAR:-npx -y @electron/asar} extract "$res/app.asar" "$res/app")
rm -rf "$res/app.asar" "$res/app.asar.unpacked" "$res/app-update.yml"
node "$here/patch-desktop.mjs" "$res/app/apps/desktop/dist-electron"
node "$here/patch-linux.mjs" "$res/app/apps/desktop/dist-electron"
rm -rf "$res/app/apps/server/dist/client"
cp -R "$client" "$res/app/apps/server/dist/client"
node "$here/brand.mjs" "$res/app/apps/server/dist/client" "$res/app/apps/desktop"
mkdir -p "$(dirname "$out")"
mv "$app" "$out"
echo "built $out"
