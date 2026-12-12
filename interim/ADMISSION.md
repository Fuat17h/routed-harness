# Admission

World: `software/turgut96fuat-copperline-routing` v1.0.0
(hash `sha256:61a39fe83300679c42a4984809b1cc9bcfcc37c39dc4130f2b75c3423cc268a8`; sent as
`software/copperline-routing`; Sim Hours adds the handle to the id).

| Incident id (stored) | Caused by | Admission result | Date passed (UTC) | Attempts | Notes (what failed before it passed) |
|---|---|---|---|---|---|
| turgut96fuat-floor-read-as-zero | plugin (copperline-route) | **passed, admitted** | 2026-12-09 | 3 | Attempt 1 (2026-12-09 11:48): `oracle_call_refused`, meaning a step of the oracle trajectory was refused, and every later check then failed. Attempt 2 (12:35): the correct action had been retagged from `needs_review` to `reversible` and a `propose_action` step added, but it failed the same way. S2 has the same tag and `propose_action` step and passed, so neither caused this. The difference left is that `plugin-field` was the only action with a parameter (`params_schema: {field: {type: string}}`, called with `field: min_tier`). Attempt 3 (queued 13:21): the action takes no parameters (its effect already sets `min_tier`) and the trajectory follows the template exactly (no `propose_action`). Attempt 3 passed: removing the action parameter fixed the refused oracle step. |
| turgut96fuat-cached-tokens-vanished | provider (usage format change) | **passed, admitted** | 2026-12-09 13:20 | 1 | The `reversible` retag was applied before its first check ran. Passed all six checks on the first run (report `01a25af6-ad97-71e3-8003-f3e9b5de6934`). |
| turgut96fuat-retry-storm-429s (withdrawn) | Pi (sub-agent retry behaviour) | failed, replaced | | 1 | Admission failed with `sim_error · ComponentLimitError`. Reproduced with `world_simulate`: at the storm's first tick (12:30) route-plugin goes over the engine's per-tick cost limit (about 10,000 units). This happened with 3, 2 or 1 copies, with the rate cut at 24 or 30 rpm, and with lighter base traffic, so the `retry_storm` fault cannot run in this world. Replaced by the row below; this id stays on the project page as failed and is not counted. |
| turgut96fuat-shared-key-429s | Pi (0.32 sub-agents fan tasks out into parallel helper sub-tasks) | **passed, admitted** | 2026-12-09 15:25 | 2 | Same incident (shared key, 429s, plan cut at 10:00, Pi image at 12:30), with the task-runner `traffic_spike` fault instead (factor 4, capped at 40 tasks a minute) and the plan limit at 28 rpm. `world_simulate` runs clean to 14:25: runners send 160 → 200 sub-tasks per 5 min and 429s go from 20 to 60 per 5 min. The router's 429 log never emits in this world, so it was removed from the evidence. Attempt 1 (15:13): `clean_world_shows_symptom`. The fix check was `state.paused == true`, which is false in a healthy world, so the world looked broken without the fault. Attempt 2 (15:19, passed, report `01a25b68-ac5d-74a7-b17d-75eedddbb22c`): the fix check is now "no 429s at the runners in the last 5 minutes" (`state.last5` key `limited` = 0). That is true in a healthy world, false during the incident, and true again after the runners are paused. |

Project checklist (project_status, 2026-12-09 15:30 UTC): world compiles ☑ · target domain ☑ ·
observability ☑ (decision-traces) · enough components ☑ (8 of 6) · ≥3 admitted ☑ (3 of 3) · sealed halves complete ☑ (3 of 3). `can_submit: true`.

## World update after the first grade (2026-12-09 20:20 UTC)

The first submission's realism row read "no evidence from kb, web": the grader did not see the
citations in `interim/SOURCES.md`. Eight source notes were added to the `runbooks` knowledge base
in the world (`kb-src-*`: caching prices, usage fields, API versioning, rate limits, multi-agent
cost, missing-key defaults, the Jev report, and the observed `setModel` timing), each with its quote
and URL. Only the world changed (new hash `sha256:4625641ff4c032d6f60568d273b1841aa7f10266392a12533d465518281376c0`);
the scenario files did not. Sim Hours marks every scenario "re-check needed" after a world change,
so all three were queued for Admission again at 20:24 UTC.
