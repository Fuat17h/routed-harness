# Plugin sketch (pre-implementation, written for the interim)

This is the router the interim world describes. It is a plan, not shipped code. Where the
Saturday build differs, DESIGN.md and POLICY.md win and this file is left as the interim record.

> Prices checked on 2026-12-09, in USD per million tokens (sources below the table).

## Model pool

| Tier | Model | Provider | Input $/MTok | Output $/MTok | Cache read | Cache write | Cache lifetime |
|---|---|---|---|---|---|---|---|
| strong (config A) | `anthropic/claude-haiku-4.5` (the model used in the setModel test) | OpenRouter (`OPENROUTER_API_KEY`) | 1.00 | 5.00 | 0.10 (0.1× input) | 1.25 (1.25× input, 5-minute cache) | 5 minutes by default; 1 hour at 2× input for the write |
| cheap (config B) | `gemini-3.5-flash-lite` | Google Gemini API (`GEMINI_API_KEY`) | 0.30 | 2.50 | 0.03 (context caching) | no write premium; explicit caches add $1.00 per MTok per hour of storage | implicit caching is automatic but "opportunistic", with no guaranteed retention or saving; best effort up to 24 hours |

Sources:
- Strong tier: OpenRouter model list, https://openrouter.ai/api/v1/models (`anthropic/claude-haiku-4.5`), and Anthropic,
  *Prompt caching*, https://platform.claude.com/docs/en/build-with-claude/prompt-caching ("By default, the cache has a 5-minute lifetime").
- Cheap tier: Google, *Gemini API pricing*, https://aistudio.google.com/docs/pricing (Gemini 3.5 Flash-Lite, paid tier), and
  *Context caching*, https://aistudio.google.com/docs/caching. OpenRouter lists the same 0.30 / 2.50 / 0.03.

Requirement: most expensive ≥ 3× cheapest per token, two providers.

**Check against this pair:** input is 3.3× (1.00 vs 0.30), but output is only 2× (5.00 vs 2.50).
If the requirement must hold on every token type, config A needs a stronger model (for example a Sonnet-class
model). Decide before the Saturday build.

## Policy v0.1 (`policy/route-policy.yaml`, to be written)

- `allowed_models`: the two above.
- `cost_ceiling_per_task_usd`: e.g. 2.00 — beyond it, no step-up, only stay or step down.
- `latency_target_p50_ms`: per LLM call.
- `floors`: any edited or read path matching `payments/**`, `auth/**` → minimum tier `strong`.
  Evaluated **after** the engine's answer, on the files actually touched so far, every call.
- `step_up`: 2 failing test runs in a row, OR 3 failed shell commands in 5 turns, OR same file
  region edited 3 times.
- `step_down`: 4 consecutive turns with no failure signal AND the cache is cold (or the
  switch estimate says it pays back within 3 calls).
- `no_switch`: cache warm AND switch_cost_next_call > 2 × stay_cost_next_call, unless a floor
  or step-up forces it.
- `kill_switch`: `/route off` → pin to config A's model for the rest of the session.

## Engines (one interface: `suggest(features) -> {model, effort, confidence, reason}`)

1. `rules` — no LLM. Session features: failed commands, test results, edit churn, turns
   without progress, prefix size.
2. `jev` (or another hosted decision model if Jev is unavailable) — sees the task text and a
   session summary. Advice only; the policy can override it.

## Switch-cost estimate (logged before every switch)

```
stay   = prefix_tokens × base_in(current) × (cache_warm ? read_mult : 1) + expected_out × out(current)
switch = prefix_tokens × base_in(target)  × write_mult(target)            + expected_out × out(target)
cache_warm = (now − last_provider_call_ts) < cache_lifetime(current) AND no compaction since
```
After the call, log `cache_read`, `cache_write`, `uncached_input`, `output` as reported.

## Routing levels

1. Between LLM calls in one session (`pi.setModel` before the next call).
2. Sub-tasks: fresh context from a written spec (goal, files, findings so far, constraints).

## Visibility

`/route` (latest decisions in plain words), receipt per task (model mix, cost, cache hit rate,
**estimated** cost if pinned to A), JSONL trace per decision.
