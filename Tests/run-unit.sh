#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p Build
node --test Tests/*.test.mjs | tee Build/unit-js.log
clang -fobjc-arc -Wall -Werror -framework Cocoa Sources/Files.m Tests/FilesTest.m -o Build/files-test
Build/files-test | tee Build/unit-native.log
