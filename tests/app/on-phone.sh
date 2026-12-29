#!/usr/bin/env bash
# Runs one part of the tests on the virtual Android phone that runs now:
#   bash tests/app/on-phone.sh walk|database|backup|both|flight|pages app-debug.apk
#
# Check the log in memory and keep it out of the pictures folder with
#   bash tests/app/on-phone.sh links app-debug.apk
#
# The virtual phone itself can end or hang. Issue 470 holds the tests of that. So this
# script leaves a file that says how the part ended, and phone-result.sh reads it.
set -euo pipefail

part=$1
apk=$2
out=app-check
# The phone gets this time to close, and then the computer ends it.
close_seconds=60
# A test can wait for a frozen phone without an end. A good one needs about 10 minutes.
test_limit=20m

# A second try keeps the pictures and the log of the first one.
if [ -d "$out" ]; then
  mv "$out" first-try
  mkdir "$out"
  mv first-try "$out/"
else
  mkdir "$out"
fi

phone=$(pgrep -o -f qemu-system)
touch "$out/started"
# The link test checks all buffers in memory. Never upload that log.
if [ "$part" != links ]; then
  (while true; do
    # A power cut ends the log, and the next turn starts it again.
    adb wait-for-device logcat -v time '*:I' || true
    sleep 1
  done) > "$out/phone-log.txt" 2>&1 &
  log=$!
fi

run_test() {
  timeout --kill-after=30 "$test_limit" npx tsx "$@"
}

run_part() {
  # This part installs the older version first. Never put the new one on in advance.
  if [ "$part" = update ]; then
    run_test tests/app/android-update.ts older-app/app-debug.apk "$apk"
    return $?
  fi
  if ! timeout 300 bash tests/app/install-android.sh "$apk" -r; then
    # The 16 KB image can lose Android itself before the app ever runs.
    # The shell still answers then. A crash after install stays a test failure.
    if [ "$part" = pages ] && grep -Eq 'Fatal signal .*[(]system_server[)]' "$out/phone-log.txt"; then
      touch "$out/phone-ended"
    fi
    return 1
  fi
  case "$part" in
    walk)
      run_test tests/app/android.ts &&
        run_test tests/app/android-choose.ts &&
        run_test tests/app/android-start.ts "$apk" &&
        run_test tests/app/android-delete.ts &&
        run_test tests/app/android-restore.ts &&
        run_test tests/app/android-lost-page.ts
      ;;
    database) run_test tests/app/android-database.ts ;;
    backup) run_test tests/app/android-backup.ts "$apk" ;;
    pages)
      local size
      size=$(adb shell getconf PAGE_SIZE) || return 1
      echo "This phone uses $size bytes per memory page."
      [ "$size" = 16384 ] && run_test tests/app/android-start.ts "$apk"
      ;;
    both)
      timeout 300 bash tests/app/install-android.sh "$STORE_APK" -r &&
        run_test tests/app/android-both.ts &&
        run_test tests/app/android-frozen.ts
      ;;
    flight)
      run_test tests/app/android-flight.ts &&
        run_test tests/app/android-map-stop.ts
      ;;
    links) run_test tests/app/android-links.ts ;;
    *)
      echo "No part has the name $part."
      return 1
      ;;
  esac
}

is_phone_there() {
  local try
  for try in 1 2 3; do
    kill -0 "$phone" 2> /dev/null || return 1
    timeout 20 adb shell true && return 0
    echo "The virtual phone gave no answer, try $try."
    sleep 5
  done
  return 1
}

status=0
if run_part; then
  touch "$out/passed"
else
  status=1
  is_phone_there || touch "$out/phone-ended"
  # The log of the phone ends when the phone ends. The machine then knows more.
  { free -m; sudo dmesg --ctime | tail -80; } > "$out/machine.txt" || true
fi

if [ -n "${log:-}" ]; then kill "$log" || true; fi
# The phone can say goodbye and still never end. The job would then wait for its limit.
(sleep "$close_seconds"; kill -9 "$phone") > /dev/null 2>&1 &
exit "$status"
