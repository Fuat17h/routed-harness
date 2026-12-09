# Plugin sketch (pre-implementation, written for the interim)

This is the router the interim world describes. It is a plan, not shipped code. Where the
Saturday build differs, DESIGN.md and POLICY.md win and this file is left as the interim record.

> Every price and lifetime below marked **VERIFY** must be checked against the provider page
> on the day you commit it and cited in `interim/SOURCES.md`. Do not commit numbers from memory.

## Model pool

| Tier | Model | Provider | Input $/MTok | Output $/MTok | Cache read | Cache write | Cache lifetime |
|---|---|---|---|---|---|---|---|
| strong (config A) | _e.g. a Claude Sonnet-class model via OpenRouter_ | OpenRouter (`OPENROUTER_API_KEY`) | VERIFY | VERIFY | VERIFY (OpenRouter passes the upstream cache price through; check the model page) | VERIFY (upstream write premium, if any) | VERIFY (upstream lifetime) |
| cheap (config B) | _e.g. a Gemini Flash-class model_ | Google Gemini API (`GEMINI_API_KEY`) | VERIFY | VERIFY | VERIFY (implicit caching discount) | VERIFY (explicit-cache storage is billed per hour) | VERIFY (implicit: best-effort) |

Requirement: most expensive ≥ 3× cheapest per token, two providers.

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
