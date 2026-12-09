# Observation: when does `pi.setModel()` take effect?

Run 2026-12-09 in the `routed-pi` container (Pi 1.8.0, `node:22-bookworm-slim`), keys only from the
git-ignored `obs/keys.env`. Probe: [`setmodel-timing.ts`](setmodel-timing.ts); runner:
[`run-setmodel-test.sh`](run-setmodel-test.sh); raw log: [`out/setmodel-timing.jsonl`](out/setmodel-timing.jsonl).

Setup: start on `google/gemini-3.5-flash-lite` (model A); the prompt makes the agent run three
`echo` tool calls, one per turn (4 provider requests). The probe calls `pi.setModel(openrouter/anthropic/claude-haiku-4.5)`
(model B) at one hook per run and logs, per request, the selected model, the model in the payload,
and the model that answered. Output tokens were capped at 1024 in `before_provider_request`
(low-credit key); the model was never changed there.

| `setModel` called in | at turn | first request served by B | late? |
|---|---|---|---|
| `tool_call` | 0 | #2 (turn 1), the next request | no |
| `turn_end` | 0 | #2 (turn 1), the next request | no |
| `turn_start` | 1 | #2 (turn 1), the same turn's request | no |
| `before_provider_request` | 1 | **#3 (turn 2)**; request #2 was already built for A and A answered it | **yes, one call late** |

`setModel` returned `true` every time and `model_select` fired immediately (`source: "set"`), so
`ctx.model` already says B while the in-flight payload still goes to A. A decision record written
from `ctx.model` at that moment would name B for a call that A served.

Side observations (small prompts, so treat as indicative only):
- Input tokens jumped on the provider switch (e.g. 737 on A → 1328 on B for the same history):
  different tokenizers and system serialisation. Switch-cost estimates must use the target's count.
- `cacheRead` was 0 on every request: the prompts are below the providers' minimum cacheable size.

Consequence for the plugin: decide in `turn_start` (or earlier), never in `before_provider_request`;
log the model from the assistant message (`message.provider/model`), not from `ctx.model`.
This is the real mechanism behind the world's `late-model-change` idea.
