/**
 * copperline-route: Pi extension entry (own code). Load with: pi -e plugin/src/index.ts
 *
 * Level 1 (between LLM calls): at turn_start, collect session signals, ask the engine, let the
 * policy decide, and call pi.setModel. In Pi 1.8.0 a setModel made in turn_start serves that
 * turn's LLM call (obs/SETMODEL_TIMING.md); made in before_provider_request it lands one call late,
 * so this plugin never switches there and never rewrites the request.
 * Level 2 (sub-tasks): the route_subtask tool runs a child Pi on a written spec in a fresh context.
 * Every decision is one JSONL record (engine input/output, rule, stay/switch estimate, usage).
 * Env: ROUTE_ENGINE=rules|score, ROUTE_POLICY=<file>, ROUTE_TRACE_DIR=<dir>, ROUTE_OFF=1.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { ENGINES, decide, loadPolicy, modelById, type Decision, type Features, type ModelEntry } from "./core.ts";

const here = typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));
const policyPath = process.env.ROUTE_POLICY ?? join(here, "..", "..", "policy", "route-policy.json");
const policy = loadPolicy(policyPath);
const engine = ENGINES[process.env.ROUTE_ENGINE ?? "rules"] ?? ENGINES.rules;
const traceDir = process.env.ROUTE_TRACE_DIR ?? join(process.cwd(), ".copperline-route");
const sessionId = `${Date.now()}`;
const tracePath = join(traceDir, `decisions-${sessionId}.jsonl`);
let routingOn = process.env.ROUTE_OFF !== "1";

const s = {
	turn: -1,
	failedTurns: [] as number[],
	failingTestsInARow: 0,
	edits: new Map<string, number>(),
	lastProgressTurn: 0,
	lastTroubleTurn: -1,
	sensitive: new Set<string>(),
	spent: 0,
	lastCallTs: null as number | null,
	compacted: false,
	prefix: 0,
	pending: null as null | Record<string, unknown>,
	decisions: [] as Record<string, unknown>[],
	calls: [] as { model: string; input: number; cacheRead: number; cacheWrite: number; output: number; usd: number; pinnedUsd: number; latencyMs: number }[],
	switches: 0,
};

function write(rec: Record<string, unknown>) {
	mkdirSync(traceDir, { recursive: true });
	appendFileSync(tracePath, JSON.stringify({ ts: new Date().toISOString(), session: sessionId, policy_version: policy.version, engine: engine.name, ...rec }) + "\n");
}
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
function textOf(x: unknown): string {
	if (typeof x === "string") return x;
	if (Array.isArray(x)) return x.map((c: any) => (typeof c === "string" ? c : c?.text ?? "")).join("\n");
	return x ? JSON.stringify(x) : "";
}
function touch(text: string) {
	for (const fl of policy.floors) for (const p of fl.paths) if (text.includes(p)) s.sensitive.add(p);
}
function entryFor(provider?: string, model?: string): ModelEntry | undefined {
	return policy.allowed_models.find((m) => m.provider === provider && m.model === model);
}
function currentEntry(ctx: any): ModelEntry {
	return entryFor(ctx?.model?.provider, ctx?.model?.id) ?? modelById(policy, policy.pinned_model);
}
function features(): Features {
	const recentFailed = s.failedTurns.filter((t) => t > s.turn - 5).length;
	return {
		turn: Math.max(s.turn, 0),
		prefix_tokens: s.prefix,
		failed_commands_last_5_turns: recentFailed,
		failing_test_runs_in_a_row: s.failingTestsInARow,
		max_same_file_edits: Math.max(0, ...s.edits.values()),
		turns_without_progress: Math.max(0, s.turn - s.lastProgressTurn),
		quiet_turns: Math.max(0, s.turn - Math.max(s.lastTroubleTurn, 0)),
		sensitive_paths: [...s.sensitive],
		spent_usd: s.spent,
		seconds_since_last_call: s.lastCallTs === null ? null : (Date.now() - s.lastCallTs) / 1000,
		compacted_since_last_call: s.compacted,
	};
}
function say(ctx: any, text: string) {
	if (ctx?.ui?.notify) ctx.ui.notify(text, "info");
	else console.log(text);
}
function receipt() {
	const mix: Record<string, number> = {};
	let input = 0, cacheRead = 0, cacheWrite = 0, output = 0, usd = 0, pinned = 0;
	for (const c of s.calls) {
		mix[c.model] = (mix[c.model] ?? 0) + 1;
		input += c.input; cacheRead += c.cacheRead; cacheWrite += c.cacheWrite; output += c.output; usd += c.usd; pinned += c.pinnedUsd;
	}
	const totalIn = input + cacheRead + cacheWrite;
	return {
		calls: s.calls.length,
		model_mix: mix,
		switches: s.switches,
		cost_usd: Number(usd.toFixed(6)),
		cache_hit_rate: totalIn ? Number((cacheRead / totalIn).toFixed(4)) : 0,
		tokens: { uncached_input: input, cache_read: cacheRead, cache_write: cacheWrite, output },
		estimated_cost_if_pinned_to_A_usd: Number(pinned.toFixed(6)),
		estimate_note: "ESTIMATE: the same token counts priced at configuration A's model; a real A run would take a different path.",
	};
}

export default function (pi: any) {
	write({ ev: "plugin_loaded", policy_path: policyPath, routing_on: routingOn, trace: tracePath });

	pi.on("tool_call", (e: any) => touch(JSON.stringify(e?.input ?? e?.args ?? {})));

	pi.on("tool_result", (e: any) => {
		const name = String(e?.toolName ?? e?.name ?? "");
		const input = e?.input ?? e?.args ?? {};
		const out = textOf(e?.content ?? e?.result?.content ?? e?.result);
		const isError = Boolean(e?.isError ?? e?.result?.isError);
		const path = String(input.path ?? input.file_path ?? "");
		touch(`${path} ${String(input.command ?? "")}`);
		if (name === "bash") {
			const cmd = String(input.command ?? "");
			const failed = isError || /exit(ed)? (with )?code:? *[1-9]/i.test(out);
			if (failed) { s.failedTurns.push(s.turn); s.lastTroubleTurn = s.turn; }
			if (/\b(pytest|tox|unittest|go test|cargo test|jest|vitest|mvn test|gradle test|npm (run )?test)\b/.test(cmd)) {
				if (failed || /\bFAILED\b|\b\d+ failed\b/.test(out)) { s.failingTestsInARow += 1; s.lastTroubleTurn = s.turn; }
				else { s.failingTestsInARow = 0; s.lastProgressTurn = s.turn; }
			}
		}
		if ((name === "edit" || name === "write") && path) {
			const n = (s.edits.get(path) ?? 0) + 1;
			s.edits.set(path, n);
			if (n === 1) s.lastProgressTurn = s.turn;
			if (n >= policy.step_up.same_file_edits) s.lastTroubleTurn = s.turn;
		}
	});

	// Pi's compaction rewrites the history: treat it as a cache reset.
	for (const ev of ["session_compact", "compaction"]) pi.on(ev, () => { s.compacted = true; write({ ev: "compaction_seen_cache_reset" }); });

	pi.on("turn_start", async (e: any, ctx: any) => {
		s.turn = typeof e?.turnIndex === "number" ? e.turnIndex : s.turn + 1;
		const cur = currentEntry(ctx);
		const f = features();
		const advice = engine.suggest(f, policy);
		const d: Decision = decide(f, cur, advice, policy, routingOn);
		let switched = false;
		if (d.model.id !== cur.id) {
			const m = ctx?.modelRegistry?.find(d.model.provider, d.model.model);
			switched = m ? Boolean(await pi.setModel(m)) : false;
			if (switched) s.switches += 1;
		}
		s.pending = {
			level: "call", turn: s.turn, from: cur.id, to: d.model.id, switched, rule: d.rule, forced: d.forced, why: d.why,
			engine_input: f, engine_output: d.advice, estimate: d.estimate, t0: Date.now(),
		};
	});

	pi.on("message_end", (e: any) => {
		const m = e?.message ?? {};
		if (m.role !== "assistant") return;
		const u = m.usage ?? {};
		const input = num(u.input), cacheRead = num(u.cacheRead), cacheWrite = num(u.cacheWrite), output = num(u.output);
		const entry = entryFor(m.provider, m.model);
		const usd = entry ? (input * entry.price.input + cacheRead * entry.price.cache_read + cacheWrite * entry.price.cache_write + output * entry.price.output) / 1e6 : num(u.cost?.total);
		const A = modelById(policy, policy.pinned_model).price;
		const pinnedUsd = (input * A.input + cacheRead * A.cache_read + cacheWrite * A.cache_write + output * A.output) / 1e6;
		const latencyMs = s.pending ? Date.now() - Number(s.pending.t0) : 0;
		s.calls.push({ model: `${m.provider}/${m.model}`, input, cacheRead, cacheWrite, output, usd, pinnedUsd, latencyMs });
		s.spent += usd;
		s.prefix = input + cacheRead + cacheWrite + output;
		s.lastCallTs = Date.now();
		s.compacted = false;
		const rec = { ev: "decision", ...(s.pending ?? { level: "call", turn: s.turn, rule: "no_decision_recorded" }), answered_by: `${m.provider}/${m.model}`,
			reported_usage: { uncached_input: input, cache_read: cacheRead, cache_write: cacheWrite, output }, actual_usd: usd, latency_ms: latencyMs,
			task_outcome: "pending_verifier" };
		delete (rec as any).t0;
		s.decisions.push(rec);
		write(rec);
		s.pending = null;
	});

	pi.on("agent_end", () => {
		const r = receipt();
		writeFileSync(join(traceDir, `receipt-${sessionId}.json`), JSON.stringify(r, null, 2));
		write({ ev: "receipt", ...r });
	});

	try { pi.registerCommand("route", {
		description: "Explain recent routing decisions. '/route off' pins configuration A's model; '/route on'; '/route receipt'.",
		handler: async (args: string, ctx: any) => {
			const a = String(args ?? "").trim();
			if (a === "off") {
				routingOn = false;
				const pin = modelById(policy, policy.pinned_model);
				const m = ctx?.modelRegistry?.find(pin.provider, pin.model);
				if (m) await pi.setModel(m);
				write({ ev: "routing_off", pinned: pin.id });
				return say(ctx, `Routing is OFF. Pi stays on ${pin.provider}/${pin.model} until '/route on'.`);
			}
			if (a === "on") { routingOn = true; write({ ev: "routing_on" }); return say(ctx, "Routing is ON."); }
			if (a === "receipt") return say(ctx, JSON.stringify(receipt(), null, 2));
			const last = s.decisions.slice(-5).map((d: any) =>
				`turn ${d.turn}: ${d.answered_by} (${d.rule}) because ${d.why}. Staying would cost about $${Number(d.estimate?.stay_usd ?? 0).toFixed(4)}, ` +
				`switching about $${Number(d.estimate?.switch_usd ?? 0).toFixed(4)} (estimates); the call actually cost $${Number(d.actual_usd ?? 0).toFixed(4)}.`);
			say(ctx, [`copperline-route ${policy.version}, engine ${engine.name}, routing ${routingOn ? "on" : "off"}.`, ...(last.length ? last : ["No decisions yet."])].join("\n"));
		},
	}); } catch (err) { write({ ev: "register_command_failed", error: String(err) }); }

	// Level 2: a sub-task in a fresh context. The child sees only the written spec, so its cache starts cold
	// and switching model there costs nothing extra. Untested end to end before the deadline (KNOWN_GAPS.md).
	try { pi.registerTool({
		name: "route_subtask",
		label: "Routed sub-task",
		description: "Hand a self-contained sub-task to a fresh Pi context with a written spec (goal, files, findings, constraints). The router picks the model; the child sees only the spec.",
		parameters: {
			type: "object",
			properties: {
				goal: { type: "string" }, files: { type: "array", items: { type: "string" } },
				findings: { type: "string" }, constraints: { type: "string" },
			},
			required: ["goal"],
		},
		async execute(_id: string, params: any) {
			const spec = [`GOAL: ${params.goal}`, `FILES: ${(params.files ?? []).join(", ") || "(none given)"}`,
				`WHAT THE PARENT ALREADY FOUND: ${params.findings ?? "(nothing)"}`, `CONSTRAINTS: ${params.constraints ?? "(none)"}`,
				"Answer with what you changed or found, in under 200 words."].join("\n");
			touch(spec);
			const f: Features = { ...features(), turn: 0, prefix_tokens: Math.ceil(spec.length / 4), seconds_since_last_call: null, compacted_since_last_call: true };
			const start = modelById(policy, policy.default_model);
			const d = decide(f, start, engine.suggest(f, policy), policy, routingOn);
			const res = spawnSync("pi", ["--print", "--provider", d.model.provider, "--model", d.model.model, spec], { encoding: "utf8", timeout: 15 * 60 * 1000 });
			write({ ev: "decision", level: "subtask", turn: s.turn, to: d.model.id, rule: d.rule, why: d.why, spec, engine_input: f, engine_output: d.advice, estimate: d.estimate, exit_code: res.status, task_outcome: "pending_verifier" });
			const text = (res.stdout || res.stderr || "(no output)").slice(-8000);
			return { content: [{ type: "text", text }], details: { model: d.model.id, rule: d.rule } };
		},
	}); } catch (err) { write({ ev: "register_tool_failed", error: String(err) }); }
}
