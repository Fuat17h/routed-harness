# Failures

**No plugin failures were observed in held-out runs, because none were made** (KNOWN_GAPS.md item 1). That means none of the three predictions in [PREDICTIONS.md](PREDICTIONS.md) can be scored as happened or not happened from runs.

| Prediction (P) | Seen in runs? | Why |
|---|---|---|
| floor-read-as-zero (0.15) | no evidence | No runs. Unit tests show a floor holds even when the engine says "cheapest" (plugin/test/core.test.ts). The plugin does fail loudly if a floor has no `min_tier`, but it does not check for a renamed key. |
| cached-tokens-vanished (0.35) | no evidence | No runs. The plugin reads Pi's normalised usage (`input`, `cacheRead`, `cacheWrite`, `output`), not raw provider fields, but this has not been checked against a provider bill. |
| shared-key-429s (0.20) | no evidence | No runs. |

One problem was observed outside the plugin, in the interim experiment: a `setModel` made in `before_provider_request` lands one call late ([obs/SETMODEL_TIMING.md](obs/SETMODEL_TIMING.md)). The plugin avoids it by switching only at `turn_start`.
