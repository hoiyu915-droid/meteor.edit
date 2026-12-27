#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
unset ME_TEST
version="$(node -p "require('./package.json').version")"
out="Build/Release/$version"
app="$HOME/Library/Caches/local.meteor.MeteorEdit/Build/Dist/Meteor Edit.app"
archive="Meteor-Edit-$version-macOS.zip"
mkdir -p "$out"
./build.sh
python3 Tools/verify-bundle.py "$app"
ditto -c -k --keepParent --norsrc --noextattr "$app" "$out/$archive"
(cd "$out" && LC_ALL=C LANG=C LC_CTYPE=C shasum -a 256 "$archive" > SHA256SUMS.txt)
python3 Tools/verify-bundle.py "$app" "$out/$archive"
echo "Release files in $out"
