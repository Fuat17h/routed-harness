/**
 * copperline-route core (own code). Policy, session features, two engines and the switch-cost
 * estimator. No Pi imports, so it runs under plain Node for the unit tests (plugin/test/).
 *
 * The engine only ADVISES (a tier, an effort and a confidence). decide() applies the policy:
 * step-up, step-down, cost ceiling, no-switch, and floors LAST, so no engine answer (and no text
 * in the task) can push a call below a floor.
 */
import { readFileSync } from "node:fs";

/** USD per million tokens. cache_write is the price of writing a new cache entry (= input when the provider charges no write premium). */
export type Price = { input: number; output: number; cache_read: number; cache_write: number };
export type ModelEntry = { id: string; provider: string; model: string; tier: number; price: Price; cache_lifetime_s: number };
export type Floor = { paths: string[]; min_tier: number; why: string };
export type Policy = {
	version: string;
	allowed_models: ModelEntry[];
	pinned_model: string;
	default_model: string;
	cost_ceiling_per_task_usd: number;
	latency_target_p50_ms: number;
	floors: Floor[];
	step_up: { failed_commands_last_5_turns: number; failing_test_runs_in_a_row: number; same_file_edits: number; turns_without_progress: number };
	step_down: { quiet_turns: number; payback_within_calls: number };
	no_switch: { switch_cost_over_stay_cost: number };
	expected_output_tokens: number;
};

export type Features = {
	turn: number;
	prefix_tokens: number;
	failed_commands_last_5_turns: number;
	failing_test_runs_in_a_row: number;
	max_same_file_edits: number;
	turns_without_progress: number;
	quiet_turns: number;
	sensitive_paths: string[];
	spent_usd: number;
	seconds_since_last_call: number | null;
	compacted_since_last_call: boolean;
};

export type Advice = { tier: number; effort: "low" | "medium" | "high"; confidence: number; reason: string; engine: string };
export interface Engine {
	name: string;
	suggest(f: Features, p: Policy): Advice;
}

export type Estimate = { stay_usd: number; switch_usd: number; cache_warm: boolean; prefix_tokens: number; target: string };
export type Decision = { model: ModelEntry; rule: string; forced: boolean; advice: Advice; estimate: Estimate; why: string };

export function loadPolicy(path: string): Policy {
	const p = JSON.parse(readFileSync(path, "utf8")) as Policy;
	if (!p.version || !Array.isArray(p.allowed_models) || p.allowed_models.length < 2) throw new Error(`policy ${path}: needs a version and at least two allowed models`);
	if (!p.allowed_models.some((m) => m.id === p.pinned_model)) throw new Error(`policy ${path}: pinned_model ${p.pinned_model} is not an allowed model`);
	for (const fl of p.floors ?? []) if (!(fl.min_tier >= 1)) throw new Error(`policy ${path}: floor ${fl.paths} has no min_tier`);
	return p;
}

export const minTier = (p: Policy) => Math.min(...p.allowed_models.map((m) => m.tier));
export const maxTier = (p: Policy) => Math.max(...p.allowed_models.map((m) => m.tier));
export function modelById(p: Policy, id: string): ModelEntry {
	const m = p.allowed_models.find((x) => x.id === id);
	if (!m) throw new Error(`no allowed model ${id}`);
	return m;
}
/** The cheapest allowed model at or above the tier. */
export function modelForTier(p: Policy, tier: number): ModelEntry {
	const ok = p.allowed_models.filter((m) => m.tier >= tier).sort((a, b) => a.tier - b.tier || a.price.input - b.price.input);
	return ok[0] ?? modelById(p, p.pinned_model);
}

// ---------------------------------------------------------------- engines (advice only)

/** Engine 1, no LLM: hand-written rules over session signals. */
export const rulesEngine: Engine = {
	name: "rules",
	suggest(f, p) {
		if (f.failing_test_runs_in_a_row >= 1 || f.failed_commands_last_5_turns >= 2)
			return { tier: maxTier(p), effort: "medium", confidence: 0.7, reason: "recent failures in this session", engine: "rules" };
		if (f.turn <= 0) return { tier: minTier(p), effort: "medium", confidence: 0.5, reason: "start on the cheap tier; nothing has failed yet", engine: "rules" };
		return { tier: minTier(p), effort: "low", confidence: 0.6, reason: "no failure signals", engine: "rules" };
	},
};

/** Engine 2, no LLM: a logistic score over the same features, with hand-set (not trained) weights. */
export const scoreEngine: Engine = {
	name: "score",
	suggest(f, p) {
		const z = -1.5 + 0.9 * f.failing_test_runs_in_a_row + 0.5 * f.failed_commands_last_5_turns + 0.4 * f.max_same_file_edits + 0.25 * f.turns_without_progress;
		const prob = 1 / (1 + Math.exp(-z));
		const strong = prob >= 0.5;
		return {
			tier: strong ? maxTier(p) : minTier(p),
			effort: strong ? "high" : "low",
			confidence: Math.abs(prob - 0.5) * 2,
			reason: `difficulty score ${prob.toFixed(2)} from session features`,
			engine: "score",
		};
	},
};

export const ENGINES: Record<string, Engine> = { rules: rulesEngine, score: scoreEngine };

// ---------------------------------------------------------------- switch cost

/** Warm = the last call was within the current model's cache lifetime and nothing compacted since. */
export function cacheWarm(f: Features, current: ModelEntry): boolean {
	return f.seconds_since_last_call !== null && f.seconds_since_last_call < current.cache_lifetime_s && !f.compacted_since_last_call;
}

/**
 * Cost of the NEXT call. Stay: the prefix is read from cache if warm, else written again.
 * Switch: the new model cannot read the old cache, so it writes the whole prefix at its write price.
 */
export function estimate(f: Features, current: ModelEntry, target: ModelEntry, p: Policy): Estimate {
	const M = 1_000_000;
	const out = p.expected_output_tokens;
	const warm = cacheWarm(f, current);
	const stay = (f.prefix_tokens * (warm ? current.price.cache_read : current.price.cache_write) + out * current.price.output) / M;
	const sw = target.id === current.id ? stay : (f.prefix_tokens * target.price.cache_write + out * target.price.output) / M;
	return { stay_usd: stay, switch_usd: sw, cache_warm: warm, prefix_tokens: f.prefix_tokens, target: target.id };
}

/** Does a switch to a cheaper model earn back its extra first-call cost within n warm calls? */
export function paysBackWithin(f: Features, current: ModelEntry, target: ModelEntry, p: Policy, n: number): boolean {
	const e = estimate(f, current, target, p);
	const extra = e.switch_usd - e.stay_usd;
	if (extra <= 0) return true;
	const M = 1_000_000;
	const perCallSaving = (f.prefix_tokens * (current.price.cache_read - target.price.cache_read) + p.expected_output_tokens * (current.price.output - target.price.output)) / M;
	return perCallSaving > 0 && extra <= n * perCallSaving;
}

// ---------------------------------------------------------------- policy decision

export function decide(f: Features, current: ModelEntry, advice: Advice, p: Policy, routingOn: boolean): Decision {
	if (!routingOn) {
		const m = modelById(p, p.pinned_model);
		return { model: m, rule: "kill_switch", forced: true, advice, estimate: estimate(f, current, m, p), why: `routing is off: pinned to ${m.id}` };
	}
	let tier = Math.min(Math.max(advice.tier, minTier(p)), maxTier(p));
	let rule = "engine_advice";
	let forced = false;
	let why = `${advice.engine} engine: ${advice.reason}`;

	// Step-up: the policy's own signal thresholds, independent of the engine.
	const su = p.step_up;
	const up =
		f.failing_test_runs_in_a_row >= su.failing_test_runs_in_a_row ? "failing_tests" :
		f.failed_commands_last_5_turns >= su.failed_commands_last_5_turns ? "failed_commands" :
		f.max_same_file_edits >= su.same_file_edits ? "same_file_edits" :
		f.turns_without_progress >= su.turns_without_progress ? "no_progress" : null;
	if (up) {
		tier = maxTier(p);
		rule = `step_up:${up}`;
		forced = true;
		why = `step up: ${up.replace(/_/g, " ")}`;
	}

	// Step-down: only after enough quiet turns, and only if the cache is cold or the switch pays back.
	if (tier < current.tier && !forced) {
		const target = modelForTier(p, tier);
		if (f.quiet_turns < p.step_down.quiet_turns) {
			tier = current.tier;
			rule = "step_down_blocked:not_quiet_long_enough";
			why = `stay: only ${f.quiet_turns} quiet turns (need ${p.step_down.quiet_turns})`;
		} else if (cacheWarm(f, current) && !paysBackWithin(f, current, target, p, p.step_down.payback_within_calls)) {
			tier = current.tier;
			rule = "step_down_blocked:warm_cache_no_payback";
			why = `stay: the cache is warm and stepping down does not pay back within ${p.step_down.payback_within_calls} calls`;
		} else {
			rule = "step_down";
			why = `step down after ${f.quiet_turns} quiet turns`;
		}
	}

	// Cost ceiling: once reached, no step-up (floors below still apply).
	if (tier > current.tier && f.spent_usd >= p.cost_ceiling_per_task_usd) {
		tier = current.tier;
		rule = "cost_ceiling";
		forced = false;
		why = `stay: task spend ${f.spent_usd.toFixed(3)} USD reached the ceiling ${p.cost_ceiling_per_task_usd}`;
	}

	// Floors last: nothing above can end below a floor.
	for (const fl of p.floors) {
		if (fl.paths.some((x) => f.sensitive_paths.includes(x)) && tier < fl.min_tier) {
			tier = fl.min_tier;
			rule = `floor:${fl.paths.join(",")}`;
			forced = true;
			why = `floor: ${fl.why}`;
		}
	}

	let target = modelForTier(p, tier);
	if (target.tier === current.tier) target = current;
	const est = estimate(f, current, target, p);

	// No-switch: an unforced switch on a warm cache that costs more than x times staying.
	if (target.id !== current.id && !forced && rule !== "step_down" && est.cache_warm && est.switch_usd > p.no_switch.switch_cost_over_stay_cost * est.stay_usd) {
		return {
			model: current,
			rule: "no_switch:warm_cache",
			forced: false,
			advice,
			estimate: est,
			why: `stay: switching costs ${est.switch_usd.toFixed(4)} vs ${est.stay_usd.toFixed(4)} USD to stay on a warm cache`,
		};
	}
	return { model: target, rule, forced, advice, estimate: est, why };
}
