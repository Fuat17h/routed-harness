# Routing policy — version 0.1.0

The file the plugin reads is [policy/route-policy.json](policy/route-policy.json). This page says the same thing in plain words. If they ever disagree, the JSON file is what runs.

**Who decides.** A decision engine only gives advice ("use the cheap model, I am 60% sure"). These rules make the decision, in this order.

| # | Rule | Setting | Why it exists |
|---|---|---|---|
| 1 | **Allowed models** | strong = Claude Haiku 4.5 via OpenRouter ($1.00 in / $5.00 out per million tokens); cheap = Gemini 3.5 Flash-Lite via Google ($0.30 / $2.50) | Only models we have priced and tested may be used. |
| 2 | **Default** | Every task starts on the cheap model | Most steps are routine. |
| 3 | **Step up** to the strong model when any of these happens: 2 failing test runs in a row; 3 failed commands in the last 5 turns; the same file edited 3 times; 6 turns without progress | (`step_up`) | These are signs the task is harder than it looked. |
| 4 | **Step down** to the cheap model only after 4 quiet turns, and only if the cache is cold or the cheaper calls earn back the switch within 3 calls | (`step_down`) | A switch throws away the warm cache; going down too early costs more than it saves. |
| 5 | **Cost ceiling** | $2.00 per task: after that, no more stepping up | Keeps one bad task from eating the budget. |
| 6 | **Don't switch** when the cache is warm and the switch would cost more than 2 times staying, unless rule 3 or 7 forces it | (`no_switch`) | Staying on a warm cache is often far cheaper. |
| 7 | **Floors** (checked last): any work touching `payments/` or `auth/` runs on the strong model | (`floors`) | Sensitive code is never left to the cheap model, whatever the engine or the task text says. |
| 8 | **Latency target** | 20 seconds median per call | Recorded on every call for comparison; it does not trigger a switch in 0.1.0. |
| 9 | **Off switch** | `/route off` (or start with `ROUTE_OFF=1`) pins Pi to the strong model | Anyone can turn routing off at once. |

"Cache warm" means the last call was less than 5 minutes ago and Pi has not compacted the conversation since.
