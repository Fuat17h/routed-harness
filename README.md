# The Routed Harness — TRP2 Week 1

A model router for the Pi coding agent (`@earendil-works/pi-coding-agent`): a Pi plugin
(copperline-route) that decides, call by call and sub-task by sub-task, which model and reasoning
effort handles the next piece of work.

## Status

| Deliverable | State |
|---|---|
| Interim: Sim Hours world, 3 incidents, predictions (`interim/`, `PREDICTIONS.md`) | world validated; 3 of 3 incidents admitted |
| Final: plugin, policy, design, A/B/Best runs on held-out ids | in progress |

Interim incidents (all admitted on Sim Hours):

| Incident id | Caused by | Root cause |
|---|---|---|
| `floor-read-as-zero` | plugin | the policy service renamed the floor key; copperline-route reads the old key, gets nothing, and treats the floor as 0 |
| `cached-tokens-vanished` | provider | the provider account switched to a new usage format, so the meter cannot find cached tokens and prices everything at the full input rate |
| `shared-key-429s` | Pi | the Pi 0.32 image makes sub-agents fan tasks out into parallel helper sub-tasks; on a shared key already cut to 28 rpm, the 429s triple |

## Layout

```
PREDICTIONS.md           probability per incident that MY plugin causes it this week, with reasons
interim/world/           world + scenario files exactly as loaded with Sim Hours Import & check
                         (world.yaml; scenarios/<id>/scenario.yaml = public half,
                          sealed.yaml = answer key, rubric.yaml = scoring and the perfect solve)
interim/ADMISSION.md     Admission result per incident, with every failed attempt and its fix
interim/SOURCES.md       mechanism -> source (by alias), plus what I observed myself
interim/drafts/          early drafts (superseded: see the note at the top of each file)
docs/PLUGIN_SKETCH.md    planned plugin design used to write the world (pre-implementation)
obs/                     Docker sandbox for Pi and the setModel timing experiment (keys only in git-ignored obs/keys.env)
```

## Safety

Pi runs only inside a container, never on a machine holding personal keys or credentials. API keys
(OpenRouter, Gemini) live only in the git-ignored `obs/keys.env`; `obs/keys.env.example` stays empty.
