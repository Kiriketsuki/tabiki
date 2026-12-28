#!/usr/bin/env bash
# Runs the browser tests in Firefox on a virtual screen of Linux.
#
# The windows of all tests lie on top of each other there. Firefox gives almost no
# frames to a window that another one covers, so an animation in it never ends. With a
# compositor on the screen, no window counts as covered.
set -euo pipefail

xcompmgr &
compositor=$!
trap 'kill "$compositor" 2>/dev/null || true' EXIT
sleep 1
if ! kill -0 "$compositor"; then
  echo 'The compositor did not start. Without it, a covered window gets no frames.' >&2
  exit 1
fi

npm run test:e2e:firefox
