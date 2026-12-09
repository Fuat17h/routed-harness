# Predictions

These are the probabilities that **my own plugin** causes each incident (or its real-world
equivalent) during this week's tuning and held-out runs, Wednesday to Saturday. They are scored on
Saturday against FAILURES.md with a Brier score (Brier 1950). This file is frozen at the interim
commit.

State of the plugin when written (2026-12-09): design only ([docs/PLUGIN_SKETCH.md](docs/PLUGIN_SKETCH.md));
no plugin code has run yet. One Pi 1.8.0 experiment has run in Docker: a `pi.setModel()` call made in
`before_provider_request` takes effect one call late ([obs/SETMODEL_TIMING.md](obs/SETMODEL_TIMING.md)).
These numbers are therefore priors from the design and the documented behaviour, not from runs.

| Incident | What "my plugin causes it" means in my runs | P | Reasons |
|---|---|---|---|
| floor-read-as-zero | A floor (payments/, auth/ or review/plan work) silently fails to apply because the plugin reads a config or policy field that is missing, renamed or mistyped, and a cheap model does the floored work. | 0.15 | Floors are applied after the engine on every call, and I will unit-test that part first, including "missing field ⇒ fail closed, not 0". But the SWE-rebench repos rarely touch payments/ or auth/, so a floor bug could exist without being **seen** in my runs. |
| cached-tokens-vanished | My receipts or cost figures misread a provider's usage fields (cached tokens missing or counted twice), so the cost I report differs from the provider's bill. | 0.35 | Two providers report usage in different shapes, and my normaliser is new. Comparing the traces with provider usage for RESULTS.md would expose a mismatch. Not higher, because that comparison is an explicit step. |
| shared-key-429s | My plugin multiplies provider requests for the same work (for example, splitting a task into sub-tasks that each call the model, or a fallback that resends to another tier), so the shared low-limit key starts answering 429. | 0.20 | Sub-agent fan-out is Pi's behaviour, outside my code. But my sub-task routing and my fallback path are both new and both add requests, and my low-limit project keys make 429s likely during the tuning runs. |

Spread: the highest is the metering path, which every run exercises. The lowest is floors, which
my runs barely exercise.
