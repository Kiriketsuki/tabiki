#!/usr/bin/env bash
# Never give a browser the checkout, the Docker socket or the runner environment.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REPOSITORY:-} == Kiriketsuki/tabiki ]]
seed=${SEED:-$((GITHUB_RUN_ID % 4294967296))}
[[ $seed =~ ^(0|[1-9][0-9]{0,9})$ && $seed -le 4294967295 ]]
image=mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e4815b5ff11cda4a541946976a4d75be8ad3aa034198628327e1e251067d79e
docker pull "$image"

kit=$PWD/out/kit
modules=$kit/tools/explorer/node_modules
mkdir -p "$kit/out" "$kit/tests/measure" "$kit/tests/helpers" "$modules/bloodwright-core"
cp -R out/measure "$kit/out/"
cp tests/measure/{session,receiver}.ts "$kit/tests/measure/"
cp tests/helpers/site-server.ts "$kit/tests/helpers/"
cp tools/explorer/{package.json,drill.ts,explore.ts,visit.ts,walk.ts} "$kit/tools/explorer/"
printf '{"type":"module"}\n' > "$kit/package.json"
(cd tests/fixtures/portugal-sample && zip -qX "$kit/sample.zip" ./*.trkip)

npm ci --prefix tools/explorer --ignore-scripts --no-audit --no-fund
cp -R tools/explorer/node_modules/{playwright,playwright-core} "$modules/"
run_visit() {
  local label=$1 driver=$2 mode=$3 fault=${4:-}
  local dir=$PWD/out/visits/$label
  local -a mounts=()
  mkdir -p "$dir"
  if [[ $driver != playwright ]]; then
    mounts+=(-v "$PWD/tools/explorer/node_modules/bloodwright-core:/work/tools/explorer/node_modules/bloodwright-core:ro")
  fi
  if [[ $driver == blood ]]; then
    mounts+=(-v "$PWD/out/blood-browser:/opt/blood-browser:ro")
  fi
  # The host never evaluates output from a driver as a shell or a workflow command.
  local status=0
  timeout --kill-after=5s 120s docker run --rm --init --network none --read-only \
    --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges \
    --memory 2g --pids-limit 512 --tmpfs /tmp:rw,size=512m --shm-size 512m \
    -e HOME=/tmp -e GITHUB_ACTIONS=true -e PLAYWRIGHT_HTML_OPEN=never \
    -v "$kit:/work:ro" -v "$dir:/proof:rw" "${mounts[@]}" -w /work "$image" \
    node tools/explorer/visit.ts "$driver" "$seed" "$mode" "$fault" > "$dir.log" 2>&1 || status=$?
  echo "Visit $label ended with code $status."
  if [[ $status -ne 0 && $driver == playwright ]]; then
    grep -Eo 'ERR_[A-Z_]{2,64}|[A-Za-z]+Error:|Timeout [0-9]+ms exceeded|^Stage [a-z]+, steps [0-9]+, fault [a-z-]+$' "$dir.log" | head -10 || true
  fi
  return "$status"
}

# The plain browser can always try the same seed if either experiment stops.
drill_driver=playwright
if run_visit chromium chromium normal; then
  drill_driver=chromium
else
  echo 'Bloodwright could not finish with Chromium.'
fi
url=https://github.com/context-dot-dev/blood-browser/releases/download/v0.1.12/blood-browser-linux-x64.gz
digest=8671c280575f8b568869f02c2dc51c84338bcbe4a8cd6ff359641ea9d3a6fd2c
if curl --proto '=https' --proto-redir '=https' -fsSL --max-time 60 "$url" -o out/blood.gz &&
  echo "$digest  out/blood.gz" | sha256sum --check; then
  gzip -dc out/blood.gz > out/blood-browser
  chmod 555 out/blood-browser
  if run_visit blood blood normal; then
    drill_driver=blood
  else
    echo 'Blood Browser could not finish.'
  fi
else
  echo 'No verified Blood Browser archive. Skip this engine.'
fi
run_visit playwright playwright normal
run_visit replay playwright normal

mode=normal
if [[ $DRILL == true ]]; then
  mode=plant
  for fault in missing-name page-error dead-end lost-words slow-step overflow early-save; do
    if ! run_visit "plant-$fault" "$drill_driver" plant "$fault"; then
      [[ $drill_driver != playwright ]] || exit 1
      run_visit "fallback-$fault" playwright plant "$fault"
    fi
    run_visit "check-$fault" playwright plant "$fault"
    run_visit "repaired-$fault" playwright repaired "$fault"
  done
fi
node tools/explorer/report.ts "$seed" "$mode" "$drill_driver"
