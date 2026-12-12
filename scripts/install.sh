#!/usr/bin/env sh
# Installs the pinned Pi (1.8.0) and copperline-route into $ROUTE_HOME (default ~/.copperline-route).
# Run inside the Pi container, never on a machine that holds your own keys.
# Then start Pi with the plugin:  pi -e "$ROUTE_HOME/plugin/src/index.ts"
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROUTE_HOME="${ROUTE_HOME:-$HOME/.copperline-route}"
npm install -g @earendil-works/pi-coding-agent@1.8.0
mkdir -p "$ROUTE_HOME"
cp -r "$ROOT/plugin" "$ROOT/policy" "$ROUTE_HOME/"
echo "Installed. Run: pi -e \"$ROUTE_HOME/plugin/src/index.ts\""
