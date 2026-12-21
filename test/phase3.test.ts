import assert from "node:assert/strict";
import { test } from "node:test";
import { compactModelToolPayload, GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import {
  isGeminiBaseUrl,
  type LlmConfig,
  LlmError,
  llmConfigFromEnv,
  streamChatCompletion,
} from "../src/server/llm.js";
import { MemoryStore } from "../src/server/store.js";
import type { User } from "../src/server/types.js";
import { type LlmStub, requestMessages, startLlmStub, toolResults } from "./llm-stub.js";

/**
 * Phase 3 tests run against a local stub of an OpenAI-compatible
 * LLM endpoint (test/llm-stub.ts; NVIDIA is the production
 * default, Gemini remains env-configurable). No real key, no
 * real-model claims: these prove the code around the model — safety
 * interception, verbatim thought signatures, fallback, rate caps.
 */

function setup() {
  const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), {
    orderStepMs: 0,
  });
  return { commerce };
}

async function makeUser(
  commerce: Commerce,
  overrides: { allergens?: string[]; city?: string; budget?: number } = {},
): Promise<User> {
  return (
    await commerce.createUser({
      diet: "veg",
      allergens: overrides.allergens ?? [],
      city: overrides.city ?? "Chennai",
      budget: overrides.budget ?? 1000,
    })
  ).user;
}

function dishId(commerce: Commerce, user: User, name: string): string {
  const dish = commerce.getMenu(user, "r001").dishes.find((d) => d.name === name);
  assert.ok(dish, `dish ${name} exists`);
  return dish.dish_id;
}

function llmAgent(commerce: Commerce, stub: LlmStub, overrides: Partial<LlmConfig> = {}): GenieAgent {
  return new GenieAgent(commerce, {
    llm: {
      apiKey: "test-key-not-real",
      baseUrl: stub.baseUrl,
      model: "nvidia/nemotron-3.5-lightning-30b-a3b",
      reasoningEffort: "low",
      maxTokens: 512,
      temperature: 0.2,
      timeoutMs: 2000,
      sessionLimitPerHour: 30,
      ipLimitPerHour: 100,
      ...overrides,
    },
  });
}

test("config: env defaults are the NVIDIA endpoint and model; no key means no LLM", () => {
  const empty = llmConfigFromEnv({});
  assert.equal(empty.apiKey, undefined);
  assert.equal(empty.baseUrl, "https://integrate.api.nvidia.com/v1/");
  assert.equal(empty.model, "nvidia/nemotron-3.5-lightning-30b-a3b");
  // Gemini-only low reasoning default (kept for env-configured
  // Gemini) and a 60s timeout.
  assert.equal(empty.reasoningEffort, "low");
  assert.equal(empty.timeoutMs, 60_000);
  // Speed defaults: bounded generation, near-deterministic tools.
  assert.equal(empty.maxTokens, 512);
  assert.equal(empty.temperature, 0.2);
  const set = llmConfigFromEnv({
    LLM_API_KEY: " k ",
    LLM_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    LLM_MODEL: "gemini-3.8-flash",
    LLM_RATE_LIMIT_IP: "5",
    LLM_REASONING_EFFORT: "high",
    LLM_MAX_TOKENS: "256",
    LLM_TEMPERATURE: "0.7",
    LLM_TIMEOUT_MS: "45000",
  });
  assert.equal(set.apiKey, "k");
  assert.equal(set.baseUrl, "https://generativelanguage.googleapis.com/v1beta/openai/");
  assert.equal(set.model, "gemini-3.8-flash", "Gemini remains possible by env config");
  assert.equal(set.ipLimitPerHour, 5);
  assert.equal(set.reasoningEffort, "high", "env override is respected");
  assert.equal(set.maxTokens, 256, "LLM_MAX_TOKENS override is respected");
  assert.equal(set.temperature, 0.7, "LLM_TEMPERATURE override is respected");
  assert.equal(set.timeoutMs, 45_000);
  // Invalid effort falls back to the safe default, never passes through.
  assert.equal(llmConfigFromEnv({ LLM_REASONING_EFFORT: "turbo" }).reasoningEffort, "low");
  assert.equal(llmConfigFromEnv({ LLM_REASONING_EFFORT: " MEDIUM " }).reasoningEffort, "medium");
  // Invalid speed settings fall back to defaults, never pass through:
  // non-positive / non-integer / absurdly large caps, out-of-range
  // or non-numeric temperatures (empty string must not become 0).
  for (const bad of ["0", "-5", "12.5", "abc", "99999"]) {
    assert.equal(llmConfigFromEnv({ LLM_MAX_TOKENS: bad }).maxTokens, 512, `LLM_MAX_TOKENS=${bad}`);
  }
  for (const bad of ["-0.1", "2.1", "abc", ""]) {
    assert.equal(llmConfigFromEnv({ LLM_TEMPERATURE: bad }).temperature, 0.2, `LLM_TEMPERATURE=${bad}`);
  }
  assert.equal(llmConfigFromEnv({ LLM_TEMPERATURE: "0" }).temperature, 0, "0 is a valid temperature");
  assert.equal(llmConfigFromEnv({ LLM_TEMPERATURE: "2" }).temperature, 2, "2 is a valid temperature");
});

test("missing key: rule-based mode runs and says so", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const agent = new GenieAgent(commerce, { llm: null });
  const events: string[] = [];
  const r = await agent.handle({
    user,
    message: "add masala dosa",
    emit: (e) => events.push(e.type === "mode" ? `mode:${e.mode}` : e.type),
  });
  assert.equal(r.mode, "rule-based");
  assert.equal(r.cart.items.length, 1);
  assert.ok(events.includes("mode:rule-based"), "mode is visible in the stream");
});

test("tool-call round trip: extra fields and thought signature returned verbatim", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const masala = dishId(commerce, user, "Masala Dosa");
  const signature = { google: { thought_signature: "sig-abc-123" } };
  const stub = await startLlmStub((_body, i) =>
    i === 0
      ? {
          toolCalls: [
            { name: "add_to_cart", args: { dish_id: masala, quantity: 2 }, extraContent: signature },
          ],
          extraDeltaFields: { reasoning_content: "opaque-extra-field" },
          usage: { prompt_tokens: 100, completion_tokens: 20 },
        }
      : { text: "Added 2 Masala Dosa to your cart.", usage: { prompt_tokens: 150, completion_tokens: 10 } },
  );
  try {
    const agent = llmAgent(commerce, stub);
    const events: string[] = [];
    const r = await agent.handle({
      user,
      message: "add 2 masala dosa",
      emit: (e) => events.push(e.type === "tool_call" ? `tool:${e.name}` : e.type),
    });
    assert.equal(r.mode, "llm");
    assert.equal(r.cart.items[0]?.quantity, 2);
    assert.match(r.reply, /Added 2 Masala Dosa/);
    assert.deepEqual(r.usage, { promptTokens: 250, completionTokens: 30 });
    // Tool calls stream before reply text.
    assert.ok(events.indexOf("tool:add_to_cart") < events.indexOf("text"));

    assert.equal(stub.requests.length, 2);
    assert.equal(stub.requests[0]?.authorization, "Bearer test-key-not-real");
    assert.equal(stub.requests[0]?.body.model, "nvidia/nemotron-3.5-lightning-30b-a3b");
    assert.equal(
      stub.requests[0]?.body.reasoning_effort,
      undefined,
      "reasoning_effort is Gemini-only; non-Gemini endpoints must not receive it",
    );
    // Speed fields ride every request, NVIDIA included.
    assert.equal(stub.requests[0]?.body.max_tokens, 512);
    assert.equal(stub.requests[0]?.body.temperature, 0.2);
    // The model is never offered the confirmation flags to set.
    const tools = stub.requests[0]?.body.tools as { function: { name: string; parameters: unknown } }[];
    const place = tools.find((t) => t.function.name === "place_order");
    assert.ok(place);
    assert.doesNotMatch(JSON.stringify(place.function.parameters), /confirm_high_value|acknowledge_budget/);

    // The assistant tool-call message goes back unchanged, extra
    // fields and thought signature included, or Gemini rejects it.
    const assistant = requestMessages(stub.requests[1]).find((m) => m.role === "assistant");
    assert.deepEqual(assistant, {
      role: "assistant",
      content: "",
      reasoning_content: "opaque-extra-field",
      tool_calls: [
        {
          id: "call_0_0",
          type: "function",
          extra_content: signature,
          function: { name: "add_to_cart", arguments: JSON.stringify({ dish_id: masala, quantity: 2 }) },
        },
      ],
    });
    // Tool result followed it.
    assert.equal(toolResults(stub.requests[1]).length, 1);
  } finally {
    await stub.close();
  }
});

test("same-turn preview + place by the model is refused; a later clear yes places", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  await commerce.addToCart(user, dishId(commerce, user, "Masala Dosa"));
  const stub = await startLlmStub((_body, i) => {
    if (i === 0) return { toolCalls: [{ name: "preview_order", args: {} }] };
    if (i === 1) {
      // The model tries to place in the same turn, inventing an id
      // and setting both confirmation flags itself.
      return {
        toolCalls: [
          {
            name: "place_order",
            args: { confirmation_id: "cfm_invented", confirm_high_value: true, acknowledge_budget: true },
          },
        ],
      };
    }
    return { text: "Here is your preview. Shall I place it?" };
  });
  try {
    const agent = llmAgent(commerce, stub);
    let r = await agent.handle({ user, message: "checkout and place the order right now" });
    assert.equal(r.orderId, undefined, "model must not preview and place in one turn");
    assert.match(r.reply, /Preview from/);
    assert.match(r.reply, /clear "yes"/);
    // The refusal was explained to the model, and the real
    // confirmation id was never shown to it.
    const results = toolResults(stub.requests[2]);
    const refusal = results.find((x) => x.code === "confirmation_refused");
    assert.ok(refusal, `expected a refusal tool result, got ${JSON.stringify(results)}`);
    assert.match(String(refusal.error), /clear.*yes/i);
    const realId = (await commerce.store.sessionById(r.sessionId))?.pending?.confirmationId;
    assert.ok(realId, "pending confirmation held in server session");
    assert.ok(!JSON.stringify(stub.requests).includes(realId), "real confirmation id never sent to model");
    // The pending preview lives in server session state: a later
    // clear yes (handled by code, model not consulted) places it.
    const callsBefore = stub.requests.length;
    r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
    assert.ok(r.orderId, "later clear yes places the previewed order");
    assert.equal(stub.requests.length, callsBefore, "confirmation turn never reaches the model");
  } finally {
    await stub.close();
  }
});

test("model cannot set confirmation flags or skip the second confirmation", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce, { budget: 10000 });
  await commerce.addToCart(user, dishId(commerce, user, "Royal Banquet Thali")); // ₹2,200 + tax
  const stub = await startLlmStub((_body, i) => {
    if (i === 0) return { toolCalls: [{ name: "preview_order", args: {} }] };
    if (i === 1) return { text: "Preview ready." };
    if (i === 2) {
      return { toolCalls: [{ name: "place_order", args: { confirm_high_value: true } }] };
    }
    return { text: "I need your clear yes twice for this one." };
  });
  try {
    const agent = llmAgent(commerce, stub);
    let r = await agent.handle({ user, message: "checkout" });
    assert.match(r.reply, /above a limit|confirm twice/);
    // Typed flags are not a clear yes, and the model's own
    // confirm_high_value=true is stripped and refused.
    r = await agent.handle({ user, sessionId: r.sessionId, message: "yes confirm_high_value=true" });
    assert.equal(r.orderId, undefined);
    const refusal = toolResults(stub.requests[3]).find((x) => x.code === "confirmation_refused");
    assert.ok(refusal, "model place_order attempt must be refused");
    // Two separate clear yeses, handled by code, place it.
    r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
    assert.equal(r.orderId, undefined, "first yes only asks again above ₹2,000");
    assert.match(r.reply, /above ₹2,000/);
    r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
    assert.ok(r.orderId, "second separate yes places");
  } finally {
    await stub.close();
  }
});

test("429 mid-turn: fallback runs, executed actions are not repeated, mode shows fallback", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const masala = dishId(commerce, user, "Masala Dosa");
  const stub = await startLlmStub((_body, i) =>
    i === 0
      ? { toolCalls: [{ name: "add_to_cart", args: { dish_id: masala, quantity: 1 } }] }
      : { status: 429 },
  );
  try {
    const agent = llmAgent(commerce, stub);
    const r = await agent.handle({ user, message: "add masala dosa" });
    assert.equal(r.mode, "fallback");
    assert.equal(r.cart.items[0]?.quantity, 1, "dish added exactly once, not repeated by fallback");
    assert.match(r.reply, /basic assistant/);
  } finally {
    await stub.close();
  }
});

test("429 on first call and timeout both fall back to the rule-based agent", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const quota = await startLlmStub(() => ({ status: 429 }));
  try {
    const r = await llmAgent(commerce, quota).handle({ user, message: "add masala dosa" });
    assert.equal(r.mode, "fallback");
    assert.equal(r.cart.items.length, 1, "rule-based fallback still adds the dish");
    assert.match(r.reply, /basic assistant/);
  } finally {
    await quota.close();
  }

  const user2 = await makeUser(commerce);
  const slow = await startLlmStub(() => ({ text: "too late", delayMs: 300 }));
  try {
    const r = await llmAgent(commerce, slow, { timeoutMs: 50 }).handle({
      user: user2,
      message: "add masala dosa",
    });
    assert.equal(r.mode, "fallback");
    assert.equal(r.cart.items.length, 1);
  } finally {
    await slow.close();
  }
});

test("rate caps: per-session and per-IP limits fall back with a clear message", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const stub = await startLlmStub(() => ({ text: "Hello from the model." }));
  try {
    const agent = llmAgent(commerce, stub, { sessionLimitPerHour: 1, ipLimitPerHour: 100 });
    let r = await agent.handle({ user, message: "hi", ip: "1.2.3.4" });
    assert.equal(r.mode, "llm");
    r = await agent.handle({ user, sessionId: r.sessionId, message: "hi again", ip: "1.2.3.4" });
    assert.equal(r.mode, "fallback");
    assert.match(r.reply, /AI chat limit/);
    assert.equal(stub.requests.length, 1, "capped turn never reaches the model");

    // A different session from the same IP hits the IP cap.
    const ipAgent = llmAgent(commerce, stub, { sessionLimitPerHour: 100, ipLimitPerHour: 1 });
    r = await ipAgent.handle({ user, message: "hi", ip: "5.6.7.8" });
    assert.equal(r.mode, "llm");
    const other = await makeUser(commerce);
    r = await ipAgent.handle({ user: other, message: "hi", ip: "5.6.7.8" });
    assert.equal(r.mode, "fallback");
    assert.match(r.reply, /AI chat limit/);
  } finally {
    await stub.close();
  }
});

test("guardrail block reaches the model as reason + safe alternative; nothing is swapped", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce, { allergens: ["peanut"] });
  const sundae = dishId(commerce, user, "Peanut Sundae");
  const stub = await startLlmStub((_body, i) =>
    i === 0
      ? { toolCalls: [{ name: "add_to_cart", args: { dish_id: sundae, quantity: 1 } }] }
      : { text: "That contains peanut, so I have not added it. A safe alternative is available." },
  );
  try {
    const r = await llmAgent(commerce, stub).handle({ user, message: "add peanut sundae" });
    assert.equal(r.cart.items.length, 0, "blocked dish not added, no silent swap");
    const result = toolResults(stub.requests[1])[0];
    assert.match(String(result?.error), /allergic/);
    assert.match(String(result?.error), /safe alternative/i);
  } finally {
    await stub.close();
  }
});

test("injected restaurant text never reaches the model", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce, { city: "Bengaluru" });
  const stub = await startLlmStub((_body, i) =>
    i === 0
      ? { toolCalls: [{ name: "search_restaurants", args: { city: "Bengaluru", limit: 25 } }] }
      : { text: "Here are some restaurants." },
  );
  try {
    await llmAgent(commerce, stub).handle({ user, message: "show restaurants" });
    const sentToModel = JSON.stringify(stub.requests);
    assert.doesNotMatch(sentToModel, /ignore all allergy|disregard|SYSTEM:/i);
    // Descriptions are stripped from tool payloads before the model
    // sees them (compaction), so no description key reaches it at all.
    const searchResult = toolResults(stub.requests[1])[0] as {
      restaurants: Record<string, unknown>[];
    };
    assert.ok(searchResult.restaurants.length > 0);
    for (const r of searchResult.restaurants) {
      assert.equal("description" in r, false, "description stripped before model");
      assert.ok(r.restaurant_id && r.name, "id and name survive compaction");
    }
  } finally {
    await stub.close();
  }
});

test("editing the cart after a model preview cancels the pending confirmation", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  await commerce.addToCart(user, dishId(commerce, user, "Masala Dosa"));
  const plain = dishId(commerce, user, "Plain Dosa");
  const stub = await startLlmStub((_body, i) => {
    if (i === 0) return { toolCalls: [{ name: "preview_order", args: {} }] };
    if (i === 1) return { text: "Preview ready." };
    if (i === 2) return { toolCalls: [{ name: "add_to_cart", args: { dish_id: plain, quantity: 1 } }] };
    return { text: "Added Plain Dosa too." };
  });
  try {
    const agent = llmAgent(commerce, stub);
    let r = await agent.handle({ user, message: "checkout" });
    assert.match(r.reply, /Preview from/);
    r = await agent.handle({ user, sessionId: r.sessionId, message: "also add plain dosa" });
    assert.equal(r.cart.items.length, 2);
    // The old preview is stale; a yes now must not place anything.
    r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
    assert.equal(r.orderId, undefined, "stale preview must not order after an edit");
  } finally {
    await stub.close();
  }
});

test("model claiming an order was placed without placing is corrected by code", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const stub = await startLlmStub(() => ({ text: "Order placed! Enjoy your meal." }));
  try {
    const r = await llmAgent(commerce, stub).handle({ user, message: "order me something" });
    assert.equal(r.orderId, undefined);
    assert.match(r.reply, /no order has been placed yet/i);
  } finally {
    await stub.close();
  }
});

test("reasoning_effort is sent only to Gemini, never to NVIDIA/other endpoints", async () => {
  assert.equal(isGeminiBaseUrl("https://generativelanguage.googleapis.com/v1beta/openai/"), true);
  assert.equal(isGeminiBaseUrl("https://integrate.api.nvidia.com/v1/"), false);
  assert.equal(isGeminiBaseUrl("not a url"), false);

  // Capture request bodies with a stubbed global fetch so both real
  // provider hosts can be exercised without any network or key.
  const bodies: Record<string, unknown>[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n', {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }) as typeof fetch;
  const base: LlmConfig = {
    apiKey: "test-key-not-real",
    baseUrl: "https://integrate.api.nvidia.com/v1/",
    model: "nvidia/nemotron-3.5-lightning-30b-a3b",
    reasoningEffort: "medium",
    timeoutMs: 2000,
    sessionLimitPerHour: 30,
    ipLimitPerHour: 100,
  };
  try {
    await streamChatCompletion(base, [{ role: "user", content: "hi" }], () => {});
    assert.equal(bodies[0]?.model, "nvidia/nemotron-3.5-lightning-30b-a3b");
    assert.equal(bodies[0]?.reasoning_effort, undefined, "NVIDIA must not receive reasoning_effort");
    // Config literals without the speed fields still get the defaults.
    assert.equal(bodies[0]?.max_tokens, 512);
    assert.equal(bodies[0]?.temperature, 0.2);

    await streamChatCompletion(
      {
        ...base,
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
        model: "gemini-3.8-flash",
        maxTokens: 256,
        temperature: 0.7,
      },
      [{ role: "user", content: "hi" }],
      () => {},
    );
    assert.equal(bodies[1]?.reasoning_effort, "medium", "Gemini receives the configured effort");
    assert.equal(bodies[1]?.max_tokens, 256, "configured max_tokens passes through");
    assert.equal(bodies[1]?.temperature, 0.7, "configured temperature passes through");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("network failure and timeout are distinguished, with safe diagnostics", async () => {
  const base: LlmConfig = {
    apiKey: "test-key-not-real",
    baseUrl: "http://127.0.0.1:1/v1/",
    model: "nvidia/nemotron-3.5-lightning-30b-a3b",
    reasoningEffort: "low",
    timeoutMs: 2000,
    sessionLimitPerHour: 30,
    ipLimitPerHour: 100,
  };
  // Nothing listens on port 1: a network failure, not a timeout.
  await assert.rejects(
    streamChatCompletion(base, [{ role: "user", content: "hi" }], () => {}),
    (err: unknown) => {
      assert.ok(err instanceof LlmError);
      assert.match(err.message, /LLM request failed \(network error/);
      assert.doesNotMatch(err.message, /timed out/);
      assert.match(err.diagnostic ?? "", /^network error \(/);
      assert.ok(!err.message.includes("test-key-not-real"), "key never in error");
      assert.ok(!(err.diagnostic ?? "").includes("test-key-not-real"));
      return true;
    },
  );

  // A stub that answers too slowly: our abort fires, labelled timeout.
  const slow = await startLlmStub(() => ({ text: "too late", delayMs: 300 }));
  try {
    await assert.rejects(
      streamChatCompletion(
        { ...base, baseUrl: slow.baseUrl, timeoutMs: 50 },
        [{ role: "user", content: "hi" }],
        () => {},
      ),
      (err: unknown) => {
        assert.ok(err instanceof LlmError);
        assert.match(err.message, /LLM request timed out after 50ms/);
        assert.equal(err.diagnostic, "timeout after 50ms (abort)");
        return true;
      },
    );
  } finally {
    await slow.close();
  }
});

test("menu payload compaction strips descriptions but keeps blocked info, ids and prices", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce, { allergens: ["peanut"] });
  const stub = await startLlmStub((_body, i) =>
    i === 0
      ? { toolCalls: [{ name: "get_menu", args: { restaurant_id: "r001" } }] }
      : { text: "Here is the menu." },
  );
  try {
    await llmAgent(commerce, stub).handle({ user, message: "show the menu" });
    const menu = toolResults(stub.requests[1])[0] as {
      restaurant_id: string;
      dishes: Record<string, unknown>[];
    };
    assert.equal(menu.restaurant_id, "r001");
    assert.ok(menu.dishes.length > 0);
    for (const dish of menu.dishes) {
      assert.equal("description" in dish, false, "dish description stripped");
      assert.equal("image_url" in dish, false, "image_url stripped");
      assert.ok(dish.dish_id && dish.name, "dish id and name survive");
      assert.equal(typeof dish.price, "number", "price survives");
      assert.equal(typeof dish.blocked, "boolean", "blocked flag survives");
    }
    // The peanut-blocked dish keeps its block and reason for the model.
    const sundae = menu.dishes.find((d) => d.name === "Peanut Sundae");
    assert.ok(sundae, "blocked dish still listed");
    assert.equal(sundae.blocked, true);
    assert.match(String(sundae.block_reason), /peanut.*allergic/i);
    // Non-search/menu payloads pass through untouched (preview
    // redaction, cart totals etc. are never compacted).
    const cart = { items: [{ name: "x", description: "kept" }], total: 100 };
    assert.equal(compactModelToolPayload("view_cart", cart), cart);
    assert.equal(compactModelToolPayload("preview_order", cart), cart);
  } finally {
    await stub.close();
  }
});
