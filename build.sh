#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")"
STORE="$HOME/Library/Caches/local.meteor.MeteorEdit/Build"
OUT="$STORE/Dist/Meteor Edit.app"
if [[ "$#" -gt 0 ]];then OUT="$1"; fi
if [[ "$OUT" != "$STORE/"* || "$OUT" != *.app ]]; then echo "請在本機 Build 快取資料夾內建立 .app"; exit 2; fi
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources" Build/Icon.iconset
python3 Tools/plist.py "$OUT/Contents/Info.plist"
node Tools/bundle.mjs "$OUT/Contents/Resources"
clang -fobjc-arc -framework AppKit Tools/Icon.m -o Build/icon
Build/icon Build/Icon.iconset
iconutil -c icns Build/Icon.iconset -o "$OUT/Contents/Resources/MeteorEdit.icns"
opts=(-arch arm64 -arch x86_64 -O2)
if [[ "$(printenv ME_TEST || true)" == 1 ]];then opts=(-DME_TEST -g); fi
clang -fobjc-arc -Wall -Werror -mmacosx-version-min=14.0 $opts -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -framework Carbon Sources/*.m -o "$OUT/Contents/MacOS/MeteorEdit"
plutil -lint "$OUT/Contents/Info.plist"
codesign --force --sign - --identifier "$(plutil -extract CFBundleIdentifier raw "$OUT/Contents/Info.plist")" "$OUT"
codesign --verify --deep --strict --verbose=2 "$OUT"
echo "Built $OUT"
