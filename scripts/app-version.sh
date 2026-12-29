#!/usr/bin/env bash
# Names the version for the builds of the phone apps. GitHub reads the two lines.
set -euo pipefail

# The same line as in publish.yml, so that Settings says the same on each device.
change=$(git log -1 --abbrev=7 --date='format:%d %B %Y' --format='%cd, %h' -- \
  src public index.html vite.config.ts package-lock.json)
# The phone and the stores need a number, and the latest tag holds it.
if [[ "${GITHUB_REF:-}" == refs/tags/v[0-9]* ]]; then
  # The owner can put two tags on one commit. Use the tag that started this run.
  tag=${GITHUB_REF#refs/tags/}
else
  tag=$(git describe --tags --abbrev=0 --match 'v[0-9]*')
fi

echo "VITE_APP_VERSION=$change"
echo "APP_VERSION=${tag#v}"
