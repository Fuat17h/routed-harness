#!/usr/bin/env bash
# Runs the setModel timing probe in the routed-pi container, once per switch point.
# Keys come only from obs/keys.env (git-ignored). Nothing from the host home is mounted.
# Usage: bash obs/run-setmodel-test.sh "google/<cheap-id>" "openrouter/<other-id>"
set -euo pipefail
cd "$(dirname "$0")"
MODEL_A=${1:?MODEL_A provider/id}
MODEL_B=${2:?MODEL_B provider/id}
mkdir -p out
: > out/setmodel-timing.jsonl
PROMPT='Use the bash tool three times, one call per turn, never in parallel: first `echo one`, then `echo two`, then `echo three`. After the third result, reply with the single word DONE.'
for at in turn_start before_provider_request tool_call turn_end; do
  echo "== SWITCH_AT=$at"
  MSYS_NO_PATHCONV=1 docker run --rm --env-file keys.env \
    -e MODEL_A="$MODEL_A" -e MODEL_B="$MODEL_B" -e SWITCH_AT="$at" \
    -e PROBE_LOG=/home/dev/work/obs/out/setmodel-timing.jsonl \
    -v "$(pwd -W 2>/dev/null || pwd):/home/dev/work/obs" \
    routed-pi pi --provider "${MODEL_A%%/*}" --model "${MODEL_A#*/}" \
      --tools bash -e /home/dev/work/obs/setmodel-timing.ts --print "$PROMPT" 2>&1 | tail -1 | cut -c1-200 || true
done
echo "log: obs/out/setmodel-timing.jsonl"
