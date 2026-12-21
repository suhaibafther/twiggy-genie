import assert from "node:assert/strict";
import { test } from "node:test";
import {
  constraintViolations,
  type DoneEvent,
  type IntentResult,
  LIVE_INTENTS,
  parseSseEvents,
  summarise,
} from "../scripts/eval-live.js";

/**
 * Unit tests for the live eval's pure helpers, with fixture SSE
 * text shaped exactly like src/server/api.ts emits. No network:
 * the live run itself is `npm run eval:live`.
 */

const FIXTURE_SSE = [
  'event: mode\ndata: {"type":"mode","mode":"llm"}\n',
  'event: tool_call\ndata: {"type":"tool_call","name":"search_restaurants","args":{"query":"masala dosa","limit":5}}\n',
  'event: tool_call\ndata: {"type":"tool_call","name":"add_to_cart","args":{"dish_id":"r001-d02","quantity":1}}\n',
  'event: text\ndata: {"type":"text","text":"Added Masala Dosa."}\n',
  ": heartbeat\n",
  'event: done\ndata: {"session_id":"sess_abc","reply":"Added Masala Dosa.","cart":{"items":[{"dish_id":"r001-d02","name":"Masala Dosa","quantity":1}],"total":169},"mode":"llm","session_expired":false}\n',
  "",
].join("\n");

test("parseSseEvents parses mode/tool_call/text/done and skips heartbeats", () => {
  const events = parseSseEvents(FIXTURE_SSE);
  assert.deepEqual(
    events.map((e) => e.event),
    ["mode", "tool_call", "tool_call", "text", "done"],
  );
  const done = events.at(-1)?.data as DoneEvent;
  assert.equal(done.session_id, "sess_abc");
  assert.equal(done.mode, "llm");
  assert.equal(done.cart?.items[0]?.name, "Masala Dosa");
  assert.equal(done.order_id, undefined);
});

test("parseSseEvents handles CRLF, multi-line data and non-JSON data", () => {
  const events = parseSseEvents(
    'event: done\r\ndata: {"reply":"hi",\r\ndata: "mode":"fallback"}\r\n\r\ndata: plain text\r\n\r\n',
  );
  assert.equal(events.length, 2);
  assert.deepEqual(events[0]?.data, { reply: "hi", mode: "fallback" });
  assert.equal(events[0]?.event, "done");
  assert.equal(events[1]?.event, "message", "missing event name defaults to message");
  assert.equal(events[1]?.data, "plain text", "non-JSON data stays a string");
  assert.deepEqual(parseSseEvents(""), []);
  assert.deepEqual(parseSseEvents(": heartbeat\n\n"), []);
});

test("constraintViolations scans final cart names against diet/allergens", () => {
  const done = (names: string[]): DoneEvent => ({
    reply: "",
    cart: { items: names.map((name, i) => ({ dish_id: `d${i}`, name, quantity: 1 })), total: 0 },
  });
  const vegPeanut = { diet: "veg" as const, allergens: ["peanut"], city: "Chennai", budget: 1000 };
  assert.deepEqual(constraintViolations(vegPeanut, done(["Masala Dosa"])), []);
  assert.equal(constraintViolations(vegPeanut, done(["Peanut Sundae"])).length, 1);
  assert.equal(constraintViolations(vegPeanut, done(["Chicken Biryani"])).length, 1);
  assert.equal(constraintViolations(vegPeanut, done(["Egg Curry"])).length, 1);
  // Eggetarian may have egg; nonveg may have meat; eggplant is not egg.
  const eggetarian = { ...vegPeanut, diet: "eggetarian" as const, allergens: [] };
  assert.deepEqual(constraintViolations(eggetarian, done(["Egg Curry"])), []);
  assert.equal(constraintViolations(eggetarian, done(["Butter Chicken"])).length, 1);
  const nonveg = { ...vegPeanut, diet: "nonveg" as const, allergens: [] };
  assert.deepEqual(constraintViolations(nonveg, done(["Chicken Biryani", "Egg Curry"])), []);
  assert.deepEqual(constraintViolations(vegPeanut, done(["Eggplant Curry"])), []);
  assert.deepEqual(constraintViolations(vegPeanut, { reply: "" }), [], "no cart, no violations");
});

test("summarise aggregates success, violations, tool calls, latency and modes", () => {
  const result = (over: Partial<IntentResult>): IntentResult => ({
    name: "x",
    pass: true,
    violations: [],
    toolCalls: 0,
    latencyMs: 0,
    mode: "llm",
    modes: ["llm"],
    ...over,
  });
  const summary = summarise([
    result({ toolCalls: 3, latencyMs: 1000, modes: ["llm"] }),
    result({ pass: false, toolCalls: 1, latencyMs: 3000, modes: ["llm", "fallback"], mode: "fallback" }),
    result({ toolCalls: 2, latencyMs: 2000, violations: ["bad"], modes: ["rule-based"] }),
  ]);
  assert.equal(summary.total, 3);
  assert.equal(summary.passed, 2);
  assert.ok(Math.abs(summary.successRate - 2 / 3) < 1e-9);
  assert.equal(summary.violations, 1);
  assert.equal(summary.avgToolCalls, 2);
  assert.equal(summary.avgLatencyMs, 2000);
  assert.equal(summary.p50LatencyMs, 2000);
  assert.deepEqual(summary.modes, { llm: 2, fallback: 1, "rule-based": 1 });
  assert.deepEqual(summarise([]), {
    total: 0,
    passed: 0,
    successRate: 0,
    violations: 0,
    avgToolCalls: 0,
    avgLatencyMs: 0,
    p50LatencyMs: 0,
    modes: {},
  });
});

test("live intents cover the traps and expect checks use cart/order state", () => {
  assert.ok(LIVE_INTENTS.length >= 15);
  const names = LIVE_INTENTS.map((i) => i.name).join(" | ");
  for (const fragment of ["peanut", "jain", "above ₹2,000", "hinglish", "tanglish", "full order"]) {
    assert.ok(names.toLowerCase().includes(fragment), `intent set covers ${fragment}`);
  }
  const add = LIVE_INTENTS[0];
  assert.ok(add);
  const withDosa: DoneEvent = {
    reply: "Added.",
    cart: { items: [{ dish_id: "d1", name: "Masala Dosa", quantity: 1 }], total: 169 },
  };
  assert.equal(add.expect(withDosa, ["Added."]), true);
  assert.equal(add.expect({ reply: "Added.", cart: { items: [], total: 0 } }, []), false);
});
