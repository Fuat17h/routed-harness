> **Superseded draft (kept for history).** These were the first ideas, written before authoring. The
> incidents that were built and admitted are `floor-read-as-zero`, `cached-tokens-vanished` and
> `shared-key-429s`; see `interim/world/` and `interim/ADMISSION.md`.

# World draft — Copperline agent platform (`software/copperline-agent-platform`)

Source text for `interim/world/world.yaml`. Convert with the Sim Hours world author skill
(start from its `templates/world-v2-software.yaml`). Tags: [doc] = from provider/Pi docs,
[obs] = observed in my own runs, [fict] = invented for the world.

## Summary

Copperline is a Toronto payments company with 220 engineers. Most coding work runs through Pi
inside per-engineer dev containers. Since this quarter the tooling team ships **copperline-route**,
a Pi plugin that picks the model and effort for each LLM call and sub-task. Bills are watched
weekly by FinOps; incidents that touch `payments/` are owned by the payments on-call.

## Teams and owners

| Team | Owns | Paged for |
|---|---|---|
| devex-tooling | Pi image, copperline-route plugin, policy file, engines, trace pipeline | plugin errors, router misbehaviour, `/route` complaints |
| platform-gateway | llm-gateway (auth, key vault, request logging, per-team budgets) | gateway 5xx, auth, budget hard-stops |
| finops | cost dashboard, weekly bill review, budget alerts | cost anomaly alerts |
| ci-infra | CI runners, required checks | CI outages |
| payments-core | `payments/` code, ledger service; consumer of Pi | payments CI red, risky PRs |
| security | policy floors review, prompt-injection reports | floor bypass |

On-call rotation: devex-tooling primary for anything with "route" in the alert; finops is
informed, not paged.

## Components (aim ≥ 8; each with kind, team, talks-to)

| id | kind | team | description | talks to |
|---|---|---|---|---|
| `pi-devcontainer` | service | devex-tooling | Pi (`@earendil-works/pi-coding-agent`, pinned version) in each engineer's container; builds system prompt, tools, history; auto-compacts near the context limit [doc] | route-plugin, llm-gateway |
| `route-plugin` | service | devex-tooling | copperline-route: hooks Pi's model selection; asks an engine, applies policy, prices switches, calls `pi.setModel` [fict, doc for API] | policy-file, engine-rules, engine-jev, trace-store |
| `policy-file` | config | devex-tooling | `route-policy.yaml` v0.1: allowed models, ceiling, floors for `payments/**` & `auth/**`, step-up/down, no-switch | — |
| `engine-rules` | service | devex-tooling | no-LLM engine over session features | — |
| `engine-jev` | external_api | devex-tooling | hosted decision model; advice with confidence | — |
| `llm-gateway` | service | platform-gateway | proxy to providers; passes requests through unchanged; logs model, usage fields, latency | anthropic, openai |
| `anthropic` | external_api | (vendor) | strong tier; explicit cache breakpoints; cache read/write multipliers and 5-min default lifetime refreshed on use [doc: Prompt caching prices A] | — |
| `openai` | external_api | (vendor) | cheap tier; automatic prefix caching for prompts above a minimum size; `cached_tokens` reported inside prompt tokens [doc: Prompt caching prices B] | — |
| `trace-store` | storage | devex-tooling | JSONL decision records per session (engine in/out, rule fired, stay/switch estimate, reported usage, outcome) | cost-dashboard |
| `cost-dashboard` | dashboard | finops | daily spend per team/model, cache hit rate, estimate-vs-reported error, switches/session | — |
| `ci` | ci | ci-infra | required checks on PRs incl. payments property tests | — |
| `alerting` | alerting | finops / devex-tooling | cost anomaly (team spend > 2× 7-day median), estimate error > 25%, floor violation | pager |

## Observability a responder can query

- **Dashboards:** cost-dashboard panels — `spend_by_team_model`, `cache_hit_rate_by_team`,
  `switches_per_session`, `estimate_vs_reported_error`.
- **Traces:** `trace-store` JSONL per decision: `ts, session, call_n, engine, engine_input,
  engine_output, rule_fired, from_model, to_model, prefix_tokens, cache_warm, idle_s,
  est_stay_usd, est_switch_usd, reported{cache_read, cache_write, uncached_in, output},
  touched_paths, outcome`.
- **Logs:** Pi session log (messages, compaction entries, model changes); gateway request log
  (model actually sent, usage as returned).
- **Metrics/alerts:** as in the alerting row.
- **CI:** check results per PR.

## Normal day

~600 Pi sessions; median 35 LLM calls; median prefix 45k tokens at the end; ~70% of calls on
the cheap tier; cache hit rate 80–90% on long sessions; 0.3 switches per session.
_(All [fict] — replace with your own tuning numbers once you have them.)_
