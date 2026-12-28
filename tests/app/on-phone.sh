#!/usr/bin/env bash
# Runs one part of the tests on the virtual Android phone that runs now:
#   bash tests/app/on-phone.sh walk|database|backup app-debug.apk
#
# The virtual phone itself can end or hang. Issue 470 holds the tests of that. So this
# script leaves a file that says how the part ended, and phone-result.sh reads it.
set -euo pipefail

part=$1
apk=$2
out=app-check
# The phone gets this time to close, and then the computer ends it.
close_seconds=60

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
(while true; do
  adb wait-for-device logcat -v time '*:I'
  sleep 1
done) > "$out/phone-log.txt" 2>&1 &
log=$!

run_part() {
  adb install -r "$apk" || return 1
  case "$part" in
    walk)
      npx tsx tests/app/android.ts && npx tsx tests/app/android-start.ts "$apk"
      ;;
    database) npx tsx tests/app/android-database.ts ;;
    backup) npx tsx tests/app/android-backup.ts "$apk" ;;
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

kill "$log" || true
# The phone can say goodbye and still never end. The job would then wait for its limit.
(sleep "$close_seconds"; kill -9 "$phone") > /dev/null 2>&1 &
exit "$status"
