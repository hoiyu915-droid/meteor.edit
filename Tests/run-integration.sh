#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p Build
export ME_TEST=1
export ME_TEST_SCRIPT="$PWD/Tests/integration.js"
export ME_TEST_ROOT="$(mktemp -d "$PWD/Build/test-XXXXXX")"
echo "$ME_TEST_ROOT" >Build/last-test
echo "Test artifacts $ME_TEST_ROOT"
app="$HOME/Library/Caches/local.meteor.MeteorEdit/Build/Test/Meteor Edit Test.app"
./build.sh "$app"
"$app/Contents/MacOS/MeteorEdit" -DidWelcome NO
