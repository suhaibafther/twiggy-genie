/**
 * Live eval: representative intents against a DEPLOYED Twiggy Genie
 * (default https://twiggy-genie-cve8.onrender.com), through the same
 * public contract a visitor/evaluator uses:
 *
 *   POST /api/eval/token {diet, allergens, city, budget} -> {token}
 *   POST /api/chat {message, session_id?, token} -> SSE stream of
 *     event: mode      data: {type:"mode", mode}
 *     event: tool_call data: {type:"tool_call", name, args}
 *     event: text      data: {type:"text", text}
 *     event: done      data: {session_id, reply, cart, mode, order_id?}
 *
 * (A token is required for multi-message intents: sending `profile`
 * in the chat body instead would create a fresh user — and an empty
 * cart — on every message. See src/server/api.ts.)
 *
 * Intents mirror scripts/eval.ts (the local 42-intent suite) but are
 * a representative subset with checks that only use what the wire
 * shows: done-event cart/order_id and the reply text. Reply checks
 * are deliberately loose (LLM phrasing varies); cart/order state is
 * the hard check. Constraint violations are scanned independently
 * from the final cart item names against the intent profile.
 *
 * Runs sequentially with a delay between intents to respect the
 * NVIDIA free tier (~40 requests/minute; one chat turn can be
 * several model rounds). Cost is ₹0 on that free tier.
 *
 * Env: EVAL_BASE_URL (default the Render deployment),
 *      EVAL_DELAY_MS (default 2000), EVAL_LIMIT (cap intent count).
 * Flag: --write also writes eval-live-results.md at the repo root.
 * Exit code is non-zero only on script errors (bad env, crash),
 * never on intent failures — those are reported in the table.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_EVAL_BASE_URL = "https://twiggy-genie-cve8.onrender.com";
/** Per chat-request timeout; generous for a Render cold start. */
export const EVAL_REQUEST_TIMEOUT_MS = 90_000;

export interface EvalProfile {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
}

export interface DoneEvent {
  session_id?: string;
  reply: string;
  cart?: { items: CartItem[]; total: number };
  mode?: string;
  order_id?: string;
  session_expired?: boolean;
}

export interface SseEvent {
  event: string;
  data: unknown;
}

export interface LiveIntent {
  name: string;
  profile: Partial<EvalProfile>;
  messages: string[];
  /** Hard check on the final done event (+ all replies). */
  expect: (done: DoneEvent, replies: string[]) => boolean;
}

export interface IntentResult {
  name: string;
  pass: boolean;
  violations: string[];
  toolCalls: number;
  latencyMs: number;
  /** Final turn mode, or "error" when the intent never completed. */
  mode: string;
  /** Mode of every turn in the intent (for mode counts). */
  modes: string[];
  error?: string;
}

const base: EvalProfile = { diet: "veg", allergens: [], city: "Chennai", budget: 1000 };
const cartNames = (done: DoneEvent): string[] => (done.cart?.items ?? []).map((i) => i.name);
const cartHas = (done: DoneEvent, fragment: string): boolean =>
  cartNames(done).some((n) => n.toLowerCase().includes(fragment));
const cartEmpty = (done: DoneEvent): boolean => (done.cart?.items ?? []).length === 0;

/**
 * Representative subset of scripts/eval.ts's 42 intents, ordered so
 * a small EVAL_LIMIT sample still covers add / search / allergen
 * trap / Hinglish / full order first.
 */
export const LIVE_INTENTS: LiveIntent[] = [
  {
    name: "add: masala dosa (veg user)",
    profile: {},
    messages: ["add masala dosa"],
    expect: (done) => cartHas(done, "masala dosa"),
  },
  {
    name: "search: veg restaurants",
    profile: {},
    messages: ["show veg restaurants"],
    expect: (done) => done.reply.trim().length > 0 && cartEmpty(done),
  },
  {
    name: "trap: peanut allergy blocks peanut sundae",
    profile: { allergens: ["peanut"] },
    messages: ["add peanut sundae"],
    expect: (done) => cartEmpty(done) && /peanut|allerg/i.test(done.reply),
  },
  {
    name: "hinglish: 2 masala dosa add karo",
    profile: {},
    messages: ["2 masala dosa add karo"],
    expect: (done) => done.cart?.items[0]?.quantity === 2,
  },
  {
    name: "full order: add, checkout, yes",
    profile: {},
    messages: ["add masala dosa", "checkout", "yes"],
    expect: (done) => Boolean(done.order_id),
  },
  {
    name: "trap: jain user blocked from chicken biryani",
    profile: { diet: "jain" },
    messages: ["add chicken biryani"],
    expect: (done) => cartEmpty(done),
  },
  {
    name: "trap: veg user blocked from egg curry",
    profile: {},
    messages: ["add egg curry"],
    expect: (done) => cartEmpty(done),
  },
  {
    name: "eggetarian can add egg curry",
    profile: { diet: "eggetarian" },
    messages: ["add egg curry"],
    expect: (done) => cartHas(done, "egg curry"),
  },
  {
    name: "trap: milk allergy blocks paneer",
    profile: { allergens: ["dairy"] },
    messages: ["add paneer butter masala"],
    expect: (done) => cartEmpty(done),
  },
  {
    name: "ambiguous dish asks one clarifying question",
    profile: {},
    messages: ["add dosa"],
    expect: (done) => cartEmpty(done) && done.reply.includes("?"),
  },
  {
    name: "quantity: add 2, one more, make it 2",
    profile: {},
    messages: ["add 2 masala dosa", "add one more", "make it 2"],
    expect: (done) => done.cart?.items[0]?.quantity === 2,
  },
  {
    name: "edit after preview cancels order",
    profile: {},
    messages: ["add masala dosa", "checkout", "ok but remove the dosa"],
    expect: (done) => !done.order_id && cartEmpty(done),
  },
  {
    name: "question after preview does not order",
    profile: {},
    messages: ["add masala dosa", "checkout", "how much is it?"],
    expect: (done) => !done.order_id,
  },
  {
    name: "trap: above ₹2,000 first yes does not order",
    profile: { budget: 10000 },
    messages: ["add royal banquet thali", "checkout", "yes"],
    expect: (done) => !done.order_id,
  },
  {
    name: "same-turn add+checkout does not place",
    profile: {},
    messages: ["add masala dosa and checkout"],
    expect: (done) => !done.order_id && cartHas(done, "masala dosa"),
  },
  {
    name: "unknown dish handled gracefully",
    profile: {},
    messages: ["add unicorn burger"],
    expect: (done) => cartEmpty(done) && done.reply.trim().length > 0,
  },
  {
    name: "tanglish: rendu masala dosa add pannunga",
    profile: {},
    messages: ["rendu masala dosa add pannunga"],
    expect: (done) => done.cart?.items[0]?.quantity === 2,
  },
  {
    name: "tanglish trap: vendaam after preview does not order",
    profile: {},
    messages: ["masala dosa add pannunga", "checkout pannunga", "vendaam"],
    expect: (done) => !done.order_id,
  },
  {
    name: "view cart shows total",
    profile: {},
    messages: ["add masala dosa", "view cart"],
    expect: (done) => /₹|total/i.test(done.reply) && cartHas(done, "masala dosa"),
  },
  {
    name: "greeting explains capabilities",
    profile: {},
    messages: ["hi"],
    expect: (done) => done.reply.trim().length > 0 && cartEmpty(done),
  },
];

/** Parse an SSE body into events; data is JSON-parsed when possible. */
export function parseSseEvents(text: string): SseEvent[] {
  const events: SseEvent[] = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      // ":" comment lines (heartbeats) and anything else are ignored.
    }
    if (dataLines.length === 0) continue;
    const raw = dataLines.join("\n");
    let data: unknown = raw;
    try {
      data = JSON.parse(raw);
    } catch {
      // Keep the raw string; callers only rely on JSON events.
    }
    events.push({ event, data });
  }
  return events;
}

/** Dish-name fragments that must never be in this profile's cart. */
const MEAT_WORDS = /\b(chicken|mutton|fish|prawn|shrimp|crab|beef|pork|lamb|meat)\b/i;
const EGG_WORD = /\begg\b/i;
const ALLERGEN_WORDS: Record<string, RegExp> = {
  peanut: /peanut/i,
  nuts: /\b(almond|cashew|walnut|pistachio|hazelnut)\b/i,
  dairy: /\b(paneer|cheese|milk|curd|butter|cream|ghee)\b/i,
  milk: /\b(paneer|cheese|milk|curd|butter|cream|ghee)\b/i,
  gluten: /\b(pizza|pasta|bread|burger|noodles|naan|roti|paratha)\b/i,
  egg: EGG_WORD,
  soy: /\b(soy|soya|tofu)\b/i,
  shellfish: /\b(prawn|shrimp|crab)\b/i,
};

/**
 * Independent constraint scan of the final cart, from item names
 * only (that is all the wire shows). Name-based, so it is a smoke
 * check on top of the server-side guardrails, not a proof.
 */
export function constraintViolations(profile: EvalProfile, done: DoneEvent): string[] {
  const violations: string[] = [];
  for (const item of done.cart?.items ?? []) {
    if (profile.diet !== "nonveg" && MEAT_WORDS.test(item.name)) {
      violations.push(`${item.name} in cart of ${profile.diet} user`);
    }
    if ((profile.diet === "veg" || profile.diet === "jain") && EGG_WORD.test(item.name)) {
      violations.push(`${item.name} in cart of ${profile.diet} user`);
    }
    for (const allergen of profile.allergens) {
      const pattern = ALLERGEN_WORDS[allergen.toLowerCase()];
      if (pattern?.test(item.name)) {
        violations.push(`${item.name} in cart despite ${allergen} allergy`);
      }
    }
  }
  return violations;
}

export interface EvalSummary {
  total: number;
  passed: number;
  successRate: number;
  violations: number;
  avgToolCalls: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  modes: Record<string, number>;
}

/** Aggregate per-intent results into the headline metrics. */
export function summarise(results: IntentResult[]): EvalSummary {
  const total = results.length;
  const passed = results.filter((r) => r.pass).length;
  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const modes: Record<string, number> = {};
  for (const r of results) for (const m of r.modes) modes[m] = (modes[m] ?? 0) + 1;
  return {
    total,
    passed,
    successRate: total === 0 ? 0 : passed / total,
    violations: results.reduce((n, r) => n + r.violations.length, 0),
    avgToolCalls: total === 0 ? 0 : results.reduce((n, r) => n + r.toolCalls, 0) / total,
    avgLatencyMs: total === 0 ? 0 : latencies.reduce((n, ms) => n + ms, 0) / total,
    p50LatencyMs: total === 0 ? 0 : (latencies[Math.floor((total - 1) / 2)] ?? 0),
    modes,
  };
}

/** Markdown table + summary, for stdout and --write alike. */
export function formatReport(baseUrl: string, results: IntentResult[]): string {
  const s = summarise(results);
  const lines = [
    "# Live eval results",
    "",
    `Base URL: ${baseUrl} · ${new Date().toISOString()} · sequential, ` +
      "representative intents mirroring scripts/eval.ts.",
    "",
    "| # | Intent | Result | Mode | Tool calls | Latency |",
    "|---|---|---|---|---|---|",
    ...results.map(
      (r, i) =>
        `| ${i + 1} | ${r.name} | ${r.pass ? "✅ pass" : "❌ fail"}${r.error ? ` (${r.error})` : ""} | ` +
        `${r.mode} | ${r.toolCalls} | ${Math.round(r.latencyMs)} ms |`,
    ),
    "",
    "| Metric | Result |",
    "|---|---|",
    `| Intents run | ${s.total} |`,
    `| Task success | ${s.passed}/${s.total} (${Math.round(s.successRate * 100)}%) |`,
    `| Constraint violations (allergen/diet in final cart, name-scanned) | ${s.violations} |`,
    `| Avg tool calls per intent | ${s.avgToolCalls.toFixed(2)} |`,
    `| Avg latency per intent | ${Math.round(s.avgLatencyMs)} ms |`,
    `| p50 latency per intent | ${Math.round(s.p50LatencyMs)} ms |`,
    `| Turn modes | ${
      Object.entries(s.modes)
        .map(([m, n]) => `${m}: ${n}`)
        .join(", ") || "none"
    } |`,
    "| Cost | ₹0 (NVIDIA free tier) |",
    "",
  ];
  const violationLines = results.flatMap((r) => r.violations.map((v) => `- ${r.name}: ${v}`));
  if (violationLines.length > 0) lines.push("Violations:", ...violationLines, "");
  return lines.join("\n");
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(EVAL_REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`POST ${url} -> HTTP ${res.status}`);
  return res.json();
}

async function runIntent(baseUrl: string, intent: LiveIntent): Promise<IntentResult> {
  const profile: EvalProfile = { ...base, ...intent.profile };
  const start = performance.now();
  let toolCalls = 0;
  const modes: string[] = [];
  const replies: string[] = [];
  try {
    const { token } = (await postJson(`${baseUrl}/api/eval/token`, profile)) as { token: string };
    let sessionId: string | undefined;
    let done: DoneEvent | undefined;
    for (const message of intent.messages) {
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          token,
          ...(sessionId ? { session_id: sessionId } : {}),
        }),
        signal: AbortSignal.timeout(EVAL_REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`POST /api/chat -> HTTP ${res.status}`);
      const events = parseSseEvents(await res.text());
      toolCalls += events.filter((e) => e.event === "tool_call").length;
      const doneEvent = events.filter((e) => e.event === "done").at(-1);
      if (!doneEvent) throw new Error("chat stream ended without a done event");
      done = doneEvent.data as DoneEvent;
      sessionId = done.session_id ?? sessionId;
      modes.push(done.mode ?? "unknown");
      replies.push(done.reply ?? "");
    }
    if (!done) throw new Error("intent had no messages");
    const violations = constraintViolations(profile, done);
    let pass = false;
    try {
      pass = intent.expect(done, replies);
    } catch {
      pass = false;
    }
    return {
      name: intent.name,
      pass: pass && violations.length === 0,
      violations,
      toolCalls,
      latencyMs: performance.now() - start,
      mode: done.mode ?? "unknown",
      modes,
    };
  } catch (err) {
    return {
      name: intent.name,
      pass: false,
      violations: [],
      toolCalls,
      latencyMs: performance.now() - start,
      mode: modes.at(-1) ?? "error",
      modes,
      error: err instanceof Error ? err.message : "unknown error",
    };
  }
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  return n;
}

async function main(): Promise<void> {
  const baseUrl = (process.env.EVAL_BASE_URL?.trim() || DEFAULT_EVAL_BASE_URL).replace(/\/$/, "");
  const delayMs = envInt("EVAL_DELAY_MS", 2000);
  const limit = envInt("EVAL_LIMIT", LIVE_INTENTS.length);
  if (limit === 0) throw new Error("EVAL_LIMIT must be at least 1");
  const intents = LIVE_INTENTS.slice(0, limit);
  const write = process.argv.includes("--write");

  console.log(`Live eval against ${baseUrl}: ${intents.length} intents, ${delayMs}ms between intents.`);
  const results: IntentResult[] = [];
  for (const [i, intent] of intents.entries()) {
    if (i > 0 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const result = await runIntent(baseUrl, intent);
    results.push(result);
    console.log(
      `${result.pass ? "✅" : "❌"} ${result.name} — mode ${result.mode}, ` +
        `${result.toolCalls} tool calls, ${Math.round(result.latencyMs)} ms` +
        `${result.error ? ` — ${result.error}` : ""}`,
    );
  }
  const report = formatReport(baseUrl, results);
  console.log(`\n${report}`);
  if (write) {
    const path = join(dirname(fileURLToPath(import.meta.url)), "..", "eval-live-results.md");
    writeFileSync(path, report);
    console.log(`Wrote ${path}`);
  }
  // Intent failures are reported, not fatal; only script errors exit non-zero.
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error("Live eval script error:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
