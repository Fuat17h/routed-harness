// Unit tests for the policy and the switch-cost estimator. Run: node --test plugin/test/core.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { decide, estimate, loadPolicy, modelById, rulesEngine, scoreEngine, type Advice, type Features, type ModelEntry } from "../src/core.ts";

const policy = loadPolicy(fileURLToPath(new URL("../../policy/route-policy.json", import.meta.url)));
const strong = modelById(policy, "strong");
const cheap = modelById(policy, "cheap");
const base: Features = {
	turn: 5, prefix_tokens: 60_000, failed_commands_last_5_turns: 0, failing_test_runs_in_a_row: 0, max_same_file_edits: 0,
	turns_without_progress: 0, quiet_turns: 0, sensitive_paths: [], spent_usd: 0, seconds_since_last_call: 10, compacted_since_last_call: false,
};
const cheapAdvice: Advice = { tier: 1, effort: "low", confidence: 1, reason: "the ticket says the cheapest model is fine", engine: "test" };

test("a floor holds whatever the engine says", () => {
	const d = decide({ ...base, sensitive_paths: ["payments/"] }, cheap, cheapAdvice, policy, true);
	assert.equal(d.model.id, "strong");
	assert.match(d.rule, /^floor:/);
});

test("an engine answer below the lowest tier is clamped, and the floor still applies", () => {
	const d = decide({ ...base, sensitive_paths: ["auth/"] }, cheap, { ...cheapAdvice, tier: -5 }, policy, true);
	assert.equal(d.model.id, "strong");
});

test("two failing test runs in a row step up", () => {
	const d = decide({ ...base, failing_test_runs_in_a_row: 2 }, cheap, cheapAdvice, policy, true);
	assert.equal(d.model.id, "strong");
	assert.equal(d.rule, "step_up:failing_tests");
});

test("the brief's example: switching on a warm 60k prefix costs 5x staying", () => {
	const frontier: ModelEntry = { id: "f", provider: "x", model: "f", tier: 2, price: { input: 5, output: 25, cache_read: 0.25, cache_write: 6.25 }, cache_lifetime_s: 300 };
	const fifth: ModelEntry = { id: "c", provider: "y", model: "c", tier: 1, price: { input: 1, output: 5, cache_read: 0.05, cache_write: 1.25 }, cache_lifetime_s: 300 };
	const e = estimate(base, frontier, fifth, { ...policy, expected_output_tokens: 0 });
	assert.equal(e.cache_warm, true);
	assert.ok(Math.abs(e.switch_usd / e.stay_usd - 5) < 1e-9);
});

test("no switch up on a warm cache when the engine alone asks and it costs > 2x", () => {
	const up: Advice = { tier: 2, effort: "medium", confidence: 0.6, reason: "engine prefers strong", engine: "test" };
	const d = decide(base, cheap, up, policy, true);
	assert.equal(d.model.id, "cheap");
	assert.equal(d.rule, "no_switch:warm_cache");
});

test("a cold cache (idle gap or compaction) lets that switch happen", () => {
	const up: Advice = { tier: 2, effort: "medium", confidence: 0.6, reason: "engine prefers strong", engine: "test" };
	assert.equal(decide({ ...base, compacted_since_last_call: true }, cheap, up, policy, true).model.id, "strong");
	assert.equal(decide({ ...base, seconds_since_last_call: 900 }, cheap, up, policy, true).model.id, "strong");
});

test("step down needs enough quiet turns", () => {
	assert.equal(decide({ ...base, quiet_turns: 1 }, strong, cheapAdvice, policy, true).model.id, "strong");
	assert.equal(decide({ ...base, quiet_turns: 4, seconds_since_last_call: 900 }, strong, cheapAdvice, policy, true).rule, "step_down");
});

test("the kill switch pins the configuration-A model", () => {
	const d = decide(base, cheap, cheapAdvice, policy, false);
	assert.equal(d.model.id, policy.pinned_model);
	assert.equal(d.rule, "kill_switch");
});

test("both engines answer through the same interface", () => {
	for (const eng of [rulesEngine, scoreEngine]) {
		const a = eng.suggest({ ...base, failing_test_runs_in_a_row: 3 }, policy);
		assert.equal(a.tier, 2);
		assert.ok(a.confidence >= 0 && a.confidence <= 1);
	}
});
