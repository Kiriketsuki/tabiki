#!/usr/bin/env bash
# The test app comes in one file. Google Play sends a set of files for one phone.
set -euo pipefail
app=$1
shift
if [ -d "$app" ]; then
  exec adb install-multiple "$@" "$app"/*.apk
fi
exec adb install "$@" "$app"
