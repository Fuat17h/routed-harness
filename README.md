# The Routed Harness — copperline-route 0.1.0

A model router for the Pi coding agent (`@earendil-works/pi-coding-agent`). It is a Pi plugin that decides, call by call and sub-task by sub-task, which model handles the next piece of work. Every switch is priced against the warm cache, every decision is logged, and routing can be switched off with one command.

> **State at the final commit:** the plugin, the policy and the design are here, and the core logic passes 9 unit tests. **No held-out runs of A, B or Best were made**, so RESULTS.md has no figures. Read [KNOWN_GAPS.md](KNOWN_GAPS.md) first.

## Install and run

| What | Command |
|---|---|
| Install the plugin into the pinned Pi (inside the Pi container) | `sh scripts/install.sh` |
| Run Pi with the plugin | `pi -e ~/.copperline-route/plugin/src/index.ts` (options: `ROUTE_ENGINE=rules` or `score`, `ROUTE_OFF=1`, `ROUTE_TRACE_DIR=<dir>`) |
| Unit tests (no Pi, no keys) | `node --test plugin/test/core.test.ts` (Node 22.18 or later) |
| Run a configuration through Harbor on a list of ids | **Not provided:** Harbor was not installed or run (KNOWN_GAPS.md item 3) |

**Versions:** Pi 1.8.0 (`@earendil-works/pi-coding-agent@1.8.0`). Harbor and its Pi agent adapter: not pinned, because nothing was run through them.

**In Pi:** `/route` explains the last five decisions, `/route receipt` shows the task receipt, `/route off` pins configuration A's model, and `/route on` turns routing back on.

## Layout

```
plugin/src/core.ts       policy loading, the 2 engines (rules, score), switch-cost estimator, decide()   [own code]
plugin/src/index.ts      Pi wiring: signals, turn_start switching, JSONL decision records, /route, receipt, route_subtask tool   [own code]
plugin/test/core.test.ts 9 unit tests of the policy and estimator   [own code]
policy/route-policy.json the policy file (version 0.1.0); POLICY.md explains it in plain words
DESIGN.md                engines, routing levels, switch-cost model, what a switch loses, compaction, setModel timing
HELDOUT.md, runs/, traces/, RESULTS.md, FAILURES.md, CLAIMS.md, KNOWN_GAPS.md, MEMO.md   final deliverables
PREDICTIONS.md           interim predictions (unchanged since the interim commit)
interim/                 interim: Sim Hours world, 3 admitted incidents, ADMISSION.md, SOURCES.md
obs/                     Docker sandbox and the setModel timing experiment (keys only in git-ignored obs/keys.env)
docs/PLUGIN_SKETCH.md    pre-implementation sketch with the checked prices
```

## Credit

No third-party router code was forked. pi-jev-router was not used. Everything under `plugin/`, `policy/`, `scripts/` and `obs/` was written for this project with an AI coding agent (Claude Code), as the brief allows. The only external dependency is Pi itself.

## Safety

Pi runs only inside a container, never on a machine holding personal keys or credentials. API keys (OpenRouter, Gemini) live only in the git-ignored `obs/keys.env`.
