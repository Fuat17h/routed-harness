# Known gaps (final submission, 2026-12-12)

1. **No held-out runs.** Configurations A, B and Best were not run on the held-out ids. `runs/` and `traces/` hold no task runs, and RESULTS.md has no figures. The plugin code was written on the deadline day, Docker and Harbor were not running on the build machine, and one SWE-rebench task takes 10 to 30 minutes.
2. **HELDOUT.md does not hold the shared list.** The program team's list was not in the repository at this commit.
3. **Harbor is not pinned or tested.** No Harbor version, agent adapter or Harbor run command is given, because none has been run. There is no trace showing the plugin loaded in a Harbor run.
4. **The plugin has not run end to end inside Pi.** Only the policy, engines and estimator ([plugin/src/core.ts](plugin/src/core.ts)) are tested, by 9 unit tests. The Pi wiring in [plugin/src/index.ts](plugin/src/index.ts) has not run. Unconfirmed in Pi 1.8.0: the `tool_result`, `agent_end` and compaction event names and payload fields; the `registerCommand` and `registerTool` signatures; whether Pi accepts a plain JSON schema for tool parameters; and the `pi --print --provider --model` flags used by sub-tasks.
5. **`task_outcome` is always `pending_verifier`.** No script copies Harbor's test result into the decision records.
6. **Effort is recorded but not applied.** Engines return an effort; the plugin never changes Pi's reasoning effort.
7. **No hosted decision model (Jev).** Both engines are our own and use no LLM. The `score` engine's weights are hand-set, not trained.
8. **The model pool may not meet the 3× rule.** Haiku 4.5 costs 3.3× Flash-Lite per input token but only 2× per output token. Prices were read on 2026-12-09 ([docs/PLUGIN_SKETCH.md](docs/PLUGIN_SKETCH.md)). The Flash-Lite cache lifetime (300 s) is our assumption: Google's implicit caching is best effort.
9. **The A-pinned cost in the receipt is an estimate.** It prices the same tokens at A's prices; a real A run would take a different path.
10. **Signals are pattern-matched.** Test and failure detection uses regular expressions on command output, so it can miss or over-count.
11. **Latency is approximate.** It is the time from the routing decision to the end of the assistant message.
