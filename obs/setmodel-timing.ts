/**
 * setModel timing probe (interim observation, not the plugin).
 *
 * Question: when an extension calls pi.setModel() mid-run, which LLM call is the first one
 * served by the new model?
 *
 * The run starts on MODEL_A. At the hook named by SWITCH_AT, on turn SWITCH_TURN, the probe calls
 * pi.setModel(MODEL_B). For every provider request it logs the turn, the model Pi had selected
 * (ctx.model), the model named in the payload, and the model that actually answered
 * (assistant message_end). Output: JSONL at $PROBE_LOG.
 *
 * Env: MODEL_A, MODEL_B as "provider/id"; SWITCH_AT = turn_start | before_provider_request |
 *      tool_call | turn_end; SWITCH_TURN (default 1, or 0 for turn_end/tool_call); PROBE_LOG.
 */
import { appendFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const SWITCH_AT = process.env.SWITCH_AT ?? "turn_end";
const defaultTurn = SWITCH_AT === "turn_end" || SWITCH_AT === "tool_call" ? 0 : 1;
const SWITCH_TURN = Number(process.env.SWITCH_TURN ?? defaultTurn);
const LOG = process.env.PROBE_LOG ?? "/home/dev/work/obs/out/setmodel-timing.jsonl";
const [B_PROVIDER, ...bRest] = (process.env.MODEL_B ?? "").split("/");
const B_ID = bRest.join("/");

let turn = -1;
let request = 0;
let switched = false;

function log(record: Record<string, unknown>) {
	appendFileSync(LOG, JSON.stringify({ t: Date.now(), switch_at: SWITCH_AT, switch_turn: SWITCH_TURN, ...record }) + "\n");
}

function payloadModel(payload: unknown): string | undefined {
	if (payload && typeof payload === "object" && "model" in payload) return String((payload as { model: unknown }).model);
	return undefined; // Gemini puts the model in the URL, not the body.
}

async function maybeSwitch(hook: string, pi: ExtensionAPI, ctx: ExtensionContext) {
	if (switched || hook !== SWITCH_AT || turn !== SWITCH_TURN) return;
	switched = true;
	const target = ctx.modelRegistry.find(B_PROVIDER, B_ID);
	if (!target) {
		log({ ev: "switch_failed", hook, turn, reason: `model ${B_PROVIDER}/${B_ID} not in registry` });
		return;
	}
	const ok = await pi.setModel(target);
	log({ ev: "setModel_called", hook, turn, request, ok, ctx_model_after: `${ctx.model?.provider}/${ctx.model?.id}` });
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", (_e, ctx) => log({ ev: "session_start", ctx_model: `${ctx.model?.provider}/${ctx.model?.id}`, model_b: process.env.MODEL_B }));
	pi.on("turn_start", async (e, ctx) => {
		turn = e.turnIndex;
		log({ ev: "turn_start", turn, ctx_model: `${ctx.model?.provider}/${ctx.model?.id}` });
		await maybeSwitch("turn_start", pi, ctx);
	});
	pi.on("before_provider_request", async (e, ctx) => {
		request += 1;
		log({ ev: "provider_request", turn, request, ctx_model: `${ctx.model?.provider}/${ctx.model?.id}`, payload_model: payloadModel(e.payload) });
		await maybeSwitch("before_provider_request", pi, ctx);
		// Low-credit test keys: cap output tokens (OpenRouter refuses Pi's default 64K). Model unchanged.
		const p = e.payload as Record<string, unknown> | null;
		if (p && typeof p === "object" && typeof p.max_tokens === "number" && p.max_tokens > 1024) return { ...p, max_tokens: 1024 };
		return undefined;
	});
	pi.on("tool_call", async (_e, ctx) => {
		await maybeSwitch("tool_call", pi, ctx);
	});
	pi.on("message_end", (e) => {
		const m = e.message as { role?: string; provider?: string; model?: string; responseModel?: string; usage?: unknown };
		if (m.role === "assistant") log({ ev: "answered_by", turn, request, provider: m.provider, model: m.model, response_model: m.responseModel, usage: m.usage });
	});
	pi.on("model_select", (e: any) => log({ ev: "model_select", turn, request, to: `${e.model?.provider}/${e.model?.id}`, source: e.source }));
	pi.on("turn_end", async (_e, ctx) => {
		await maybeSwitch("turn_end", pi, ctx);
	});
}
