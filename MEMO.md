# To: Copperline VP of Engineering — model routing for Pi

**Recommendation: do not turn routing on yet.** We have built copperline-route 0.1.0, but we have not yet run it on the held-out tasks. We cannot tell you what it saves or what it costs in failed tasks, and we will not guess.

**What routing saved and cost on these tasks:** unknown, because no held-out runs were made (RESULTS.md is empty on purpose). What we do know is how a switch is priced. On a warm 60,000-token session, switching to a model at one fifth of the price makes the next call about 5 times dearer than staying. The plugin therefore switches mostly when the cache is already cold: after an idle gap, after a compaction, or at the start of a sub-task.

**What an engineer will see.** Every model choice is written down with its reason, its cost estimate and the cost the provider reported. `/route` explains the last five decisions in plain words, and each task ends with a receipt: the model mix, the cost, the cache hit rate, and an estimate of the cost pinned to the strong model. Work touching `payments/` or `auth/` always runs on the strong model.

**How to turn it off.** Type `/route off`, or start Pi with `ROUTE_OFF=1`, or start Pi without the plugin. Pi then stays on one pinned model.

**Next step:** run the strong-model, cheap-model and routed configurations on the shared held-out tasks, then decide from those numbers.
