# Claims

| Claim | Confidence | Evidence |
|---|---|---|
| In the policy code, a floor holds whatever the engine advises, including advice below the lowest tier. | High for the code, untested inside Pi | [plugin/src/core.ts](plugin/src/core.ts) `decide()` (floors last); [plugin/test/core.test.ts](plugin/test/core.test.ts), 2 tests |
| The switch estimate follows from prefix size, cache state and prices, and reproduces the brief's 5× example. | High for the formula; not checked against reported usage | core.ts `estimate()`; unit test "the brief's example" |
| The two engines are interchangeable without touching the policy. | High in unit tests | core.ts `ENGINES`; unit test "both engines" |
| In Pi 1.8.0, `pi.setModel` called in `turn_start` serves that turn's LLM call; called in `before_provider_request` it lands one call late. | High, one model pair observed | [obs/SETMODEL_TIMING.md](obs/SETMODEL_TIMING.md), `obs/out/setmodel-timing.jsonl` |
| The plugin loads in Pi 1.8.0 and writes a decision record per LLM call, with estimates and reported usage, plus a receipt. | Medium: one 2-call smoke test, not a held-out run | [traces/smoke/](traces/smoke/) |
| Routing saves money, or costs pass rate, on SWE-rebench. | **No claim**: no held-out runs | RESULTS.md (empty) |
