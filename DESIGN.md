# Design — copperline-route 0.1.0

**Engines and their interface.** Every engine implements `suggest(features, policy) -> {tier, effort, confidence, reason, engine}` ([plugin/src/core.ts](plugin/src/core.ts)). There are two, and neither uses an LLM. `rules` is a set of hand-written rules over session signals. `score` is a logistic score over the same signals, with hand-set weights; it is not trained. Choose one with `ROUTE_ENGINE=rules|score`; the policy file does not change. Jev was not used. `decide()` applies the policy to the advice. The floors are checked last, so no advice can end below a floor.

**Signals** (collected in [plugin/src/index.ts](plugin/src/index.ts)): failed `bash` commands; failing test runs (`pytest`, `npm test` and similar); edits to the same file; turns without progress; floor paths seen in tool inputs; spend so far; time since the last call; compaction.

**Levels of routing.**
1. *Between LLM calls.* At `turn_start` the plugin decides and calls `pi.setModel`. The call keeps Pi's full context: the plugin never rewrites the request.
2. *Sub-tasks.* The `route_subtask` tool starts a child `pi --print` in a fresh context. The child receives only a written spec: goal, files, what the parent already found, and constraints. Its cache starts cold, so choosing its model costs nothing extra. Its cost is a new prefix (the spec plus Pi's system prompt) written at the child model's prices.

**Switch-cost model.** For the next call, with a prefix of P tokens and expected output O:
- stay = P × (cache-read price if warm, otherwise cache-write price) + O × output price;
- switch = P × the target's cache-write price + O × the target's output price.

Warm means the time since the last call is under the model's cache lifetime and there has been no compaction since. Both estimates go into the decision record, next to the cached and uncached tokens the provider reported for that call. The brief's example (a 60k prefix, read 0.05×, write 1.25×, a model at one fifth of the price) gives switch = 5 × stay. A unit test checks this.

**What a switch loses.** The new model cannot read the old model's prompt cache, so the whole prefix is written again. Pi drops the previous model's thinking blocks. The providers also format tool calls and reasoning differently, so the new model sees the history re-serialised. We saw this in the `setModel` test: the input tokens for the same history went from 737 to 1,328 on the switch.

**Compaction.** Pi's compaction replaces the history, so the next call cannot hit the cache. The plugin marks the cache cold after a compaction event, which makes that moment a cheap time to switch.

**When a model change takes effect.** We tested Pi 1.8.0 in Docker with a probe extension that switched models at each hook and logged which model answered each call ([obs/SETMODEL_TIMING.md](obs/SETMODEL_TIMING.md), raw log in `obs/out/`). `setModel` called in `turn_start`, `tool_call` or `turn_end` serves the next LLM call. Called in `before_provider_request`, it lands one call late, while `ctx.model` already reports the new model. That is why the plugin switches only at `turn_start` and logs the model that actually answered.

**Effort.** The engines return an effort, and it is recorded, but 0.1.0 does not change Pi's reasoning effort (see KNOWN_GAPS.md).
