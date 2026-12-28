#!/usr/bin/env bash
# Says how a part of the tests ended on the virtual phone:
#   bash tests/app/phone-result.sh 1|2
#
# If the phone itself ended on the first try, the part gets one new phone. A test that
# failed on a phone that still runs never starts again.
set -euo pipefail

try=$1
out=app-check

if [ -e "$out/passed" ]; then
  echo "The part passed on try $try."
  exit 0
fi

if [ ! -e "$out/started" ]; then
  words='The virtual phone did not start'
elif [ -e "$out/phone-ended" ]; then
  words='The virtual phone ended'
else
  echo '::error::The test failed, and the virtual phone still ran. So the test does not start again.'
  exit 1
fi

if [ "$try" != 1 ]; then
  echo "::error::$words, also on the second try."
  exit 1
fi

echo "::warning::$words. The part starts one time again on a new phone."
pkill -9 -f qemu-system || true
echo 'again=true' >> "$GITHUB_OUTPUT"
