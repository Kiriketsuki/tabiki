#!/usr/bin/env bash
# Runs one test on the virtual iPhone:
#   bash tests/app/on-iphone.sh tests/app/iphone.ts <folder of App.app>
#
# The virtual iPhone itself can fail, and iphone-phone.ts then writes down how. The test
# gets one new phone for that. A test that failed on a good phone never starts again.
set -euo pipefail

test=$1
app=$2
out=app-check
fault="$out/phone-ended"
first="$out/first-try-$(basename "$test" .ts)"
phone=Tabiki
if [ "$(basename "$test")" = iphone-links.ts ]; then
  export TABIKI_LINK_TEST=1
  phone=TabikiLinks
  # This simulator belongs only to this walk on the disposable GitHub Mac.
  if [ "${GITHUB_ACTIONS:-}" = true ]; then
    trap 'xcrun simctl shutdown TabikiLinks || true; xcrun simctl delete TabikiLinks || true' EXIT
  fi
fi

for try in 1 2; do
  rm -f "$fault"
  if npx tsx "$test" "$app"; then exit 0; fi

  if [ ! -e "$fault" ]; then
    echo '::error::The test failed, and the virtual iPhone still ran. So the test does not start again.'
    exit 1
  fi
  words=$(cat "$fault")
  if [ "$try" = 2 ]; then
    echo "::error::$words This was the second try."
    exit 1
  fi
  echo "::warning::$words The test starts one time again on a new phone."
  mkdir -p "$first"
  find "$out" -maxdepth 1 -type f -exec mv {} "$first/" \;
  xcrun simctl shutdown "$phone" || true
  xcrun simctl delete "$phone"
done
