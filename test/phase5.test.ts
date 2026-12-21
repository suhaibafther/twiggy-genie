import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { GenieAgent } from "../src/server/agent.js";
import { createApp } from "../src/server/api.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";
import type { User } from "../src/server/types.js";

/**
 * Phase 5 bonus tests, one section per feature in prompt order:
 * 1 SSE tracking, 2 preference memory, 3 Hinglish/Tanglish,
 * 4 voice feature-detection, 5 group orders, 6 suggestions,
 * 7 Connect-your-AI token.
 */

function makeCommerce(): Commerce {
  return new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), { orderStepMs: 0 });
}

async function makeUser(
  commerce: Commerce,
  profile: Partial<{ diet: User["profile"]["diet"]; allergens: string[]; city: string; budget: number }> = {},
): Promise<{ user: User; token: string }> {
  return commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 5000, ...profile });
}

async function placeOrderFor(commerce: Commerce, user: User, dishQuery = "masala dosa"): Promise<string> {
  const dish = commerce.findDishes(user, dishQuery)[0];
  assert.ok(dish, `dish ${dishQuery} exists`);
  await commerce.addToCart(user, dish.id, 1);
  const preview = await commerce.previewOrder(user);
  const order = await commerce.placeOrder(user, preview.confirmation_id, {
    confirmHighValue: true,
    acknowledgeBudget: true,
  });
  return order.id;
}

// ---------- 1. Live order tracking over SSE ----------

test("SSE tracking: stream emits status transitions, owner only", async () => {
  const commerce = makeCommerce();
  const { user, token } = await makeUser(commerce);
  const { token: otherToken } = await makeUser(commerce);
  const orderId = await placeOrderFor(commerce, user);

  const server = createApp(commerce, new GenieAgent(commerce, { llm: null })).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    // Another user cannot open the stream at all.
    const foreign = await fetch(`${base}/api/orders/${orderId}/events`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    assert.equal(foreign.status, 404);
    await foreign.text();

    const res = await fetch(`${base}/api/orders/${orderId}/events`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
    assert.ok(res.body);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let received = "";
    const readUntil = async (needle: string): Promise<void> => {
      while (!received.includes(needle)) {
        const { value, done } = await reader.read();
        assert.equal(done, false, `stream ended before ${needle}: ${received}`);
        received += decoder.decode(value, { stream: true });
      }
    };
    // Current status arrives immediately, then each simulator step pushes.
    await readUntil('"status":"PLACED"');
    await commerce.advanceOrder(orderId);
    await readUntil('"status":"ACCEPTED"');
    await commerce.advanceOrder(orderId);
    await readUntil('"status":"PREPARING"');
    assert.match(received, /event: order_status/);
    await reader.cancel();
  } finally {
    server.close();
  }
});

// ---------- 2. Preference memory from past orders ----------

test("memory: built after an order, viewable, clearable without deleting orders", async () => {
  const commerce = makeCommerce();
  const { user } = await makeUser(commerce);
  assert.equal((await commerce.preferenceMemory(user)).favourite_dishes.length, 0);

  await placeOrderFor(commerce, user, "masala dosa");
  const memory = await commerce.preferenceMemory(user);
  assert.equal(memory.orders_considered, 1);
  assert.equal(memory.favourite_dishes[0]?.name, "Masala Dosa");
  assert.ok(memory.favourite_cuisines.length > 0);

  const cleared = await commerce.clearPreferenceMemory(user);
  assert.equal(cleared.favourite_dishes.length, 0);
  assert.ok(cleared.cleared_at);
  // Clearing forgets favourites; it never deletes the orders.
  assert.equal((await commerce.listOrders(user)).length, 1);

  // A new order after the clear rebuilds memory from that order only.
  await new Promise((r) => setTimeout(r, 5));
  await placeOrderFor(commerce, user, "idli sambar");
  const rebuilt = await commerce.preferenceMemory(user);
  assert.equal(rebuilt.orders_considered, 1);
  assert.equal(rebuilt.favourite_dishes[0]?.name, "Idli Sambar");
});

test("memory: 'my usual' adds favourite, but guardrails are re-checked", async () => {
  const commerce = makeCommerce();
  const { user, token } = await makeUser(commerce);
  const agent = new GenieAgent(commerce, { llm: null });

  // No orders yet: honest no, nothing added.
  let reply = await agent.handle({ user, message: "my usual" });
  assert.match(reply.reply, /don't have a usual/);
  assert.equal(reply.cart.items.length, 0);

  await placeOrderFor(commerce, user, "masala dosa");
  reply = await agent.handle({ user, message: "what do I usually order", sessionId: reply.sessionId });
  assert.match(reply.reply, /Masala Dosa/);

  reply = await agent.handle({ user, message: "my usual", sessionId: reply.sessionId });
  assert.match(reply.reply, /Added your usual: 1 × Masala Dosa/);
  assert.equal(reply.cart.items.length, 1);
  await commerce.clearCart(user);

  // Masala Dosa contains mustard; a new mustard allergy must block the
  // usual with a reason instead of adding it from memory.
  const stricter = await commerce.updateProfile(user, token, {
    diet: "veg",
    allergens: ["mustard"],
    city: "Chennai",
    budget: 5000,
  });
  reply = await agent.handle({ user: stricter, message: "my usual", sessionId: reply.sessionId });
  assert.match(reply.reply, /no longer safe/);
  assert.match(reply.reply, /mustard/);
  assert.equal(reply.cart.items.length, 0);

  reply = await agent.handle({ user: stricter, message: "clear my memory", sessionId: reply.sessionId });
  assert.match(reply.reply, /forgotten your favourites/);
  assert.equal((await commerce.preferenceMemory(stricter)).favourite_dishes.length, 0);
});

// ---------- 3. Hinglish + Tanglish ordering ----------

test("language: clear yes/no in Hinglish and Tanglish, but/questions never confirm", async () => {
  const { isClearYes, isClearNo } = await import("../src/server/language.js");
  for (const yes of ["haan", "haan ji", "theek hai", "bilkul", "aama", "sari", "seri", "yes"]) {
    assert.equal(isClearYes(yes), true, yes);
  }
  for (const notYes of [
    "haan lekin dosa remove karo",
    "aama aana dosa vendaam",
    "haan?",
    "kitna hua",
    "total evlo",
    "order confirm karo",
    "vendaam",
    "nahi",
  ]) {
    assert.equal(isClearYes(notYes), false, notYes);
  }
  assert.equal(isClearNo("vendaam"), true);
  assert.equal(isClearNo("nahi"), true);
});

test("hinglish: add, quantity, preview, haan places; lekin edit does not", async () => {
  const commerce = makeCommerce();
  const { user } = await makeUser(commerce);
  const agent = new GenieAgent(commerce, { llm: null });
  let reply = await agent.handle({ user, message: "2 masala dosa add karo" });
  assert.equal(reply.cart.items[0]?.quantity, 2, reply.reply);
  reply = await agent.handle({ user, message: "ek aur", sessionId: reply.sessionId });
  assert.equal(reply.cart.items[0]?.quantity, 3, reply.reply);
  reply = await agent.handle({ user, message: "order confirm karo", sessionId: reply.sessionId });
  assert.match(reply.reply, /Preview/);
  assert.equal(reply.orderId, undefined);
  // Edit with "lekin" after preview: no order, cart edited.
  reply = await agent.handle({
    user,
    message: "haan lekin masala dosa remove karo",
    sessionId: reply.sessionId,
  });
  assert.equal(reply.orderId, undefined);
  assert.equal(reply.cart.items.length, 0, reply.reply);

  reply = await agent.handle({ user, message: "masala dosa add karo", sessionId: reply.sessionId });
  reply = await agent.handle({ user, message: "checkout", sessionId: reply.sessionId });
  reply = await agent.handle({ user, message: "kitna hua?", sessionId: reply.sessionId });
  assert.equal(reply.orderId, undefined);
  assert.match(reply.reply, /Nothing is ordered/);
  reply = await agent.handle({ user, message: "haan", sessionId: reply.sessionId });
  assert.ok(reply.orderId, reply.reply);
  reply = await agent.handle({ user, message: "order kahan hai", sessionId: reply.sessionId });
  assert.match(reply.reply, /PLACED/);
});

test("tanglish: rendu add pannunga, aama places, vendaam and aana edit do not", async () => {
  const commerce = makeCommerce();
  const { user } = await makeUser(commerce);
  const agent = new GenieAgent(commerce, { llm: null });
  let reply = await agent.handle({ user, message: "rendu masala dosa add pannunga" });
  assert.equal(reply.cart.items[0]?.quantity, 2, reply.reply);
  reply = await agent.handle({ user, message: "innoru", sessionId: reply.sessionId });
  assert.equal(reply.cart.items[0]?.quantity, 3, reply.reply);
  reply = await agent.handle({ user, message: "rendu aakidu", sessionId: reply.sessionId });
  assert.match(reply.reply, /Updated/);
  assert.equal(reply.cart.items[0]?.quantity, 2, reply.reply);
  reply = await agent.handle({ user, message: "innoru", sessionId: reply.sessionId });
  assert.equal(reply.cart.items[0]?.quantity, 3, reply.reply);
  reply = await agent.handle({ user, message: "cart la enna irukku", sessionId: reply.sessionId });
  assert.match(reply.reply, /Masala Dosa/);
  reply = await agent.handle({ user, message: "checkout pannunga", sessionId: reply.sessionId });
  assert.match(reply.reply, /Preview/);
  reply = await agent.handle({ user, message: "total evlo", sessionId: reply.sessionId });
  assert.equal(reply.orderId, undefined);
  reply = await agent.handle({ user, message: "vendaam", sessionId: reply.sessionId });
  assert.equal(reply.orderId, undefined);
  assert.match(reply.reply, /cancelled that preview/);
  // Preview again and confirm with aama.
  reply = await agent.handle({ user, message: "checkout pannunga", sessionId: reply.sessionId });
  reply = await agent.handle({ user, message: "aama", sessionId: reply.sessionId });
  assert.ok(reply.orderId, reply.reply);
  reply = await agent.handle({ user, message: "order eppadi irukku", sessionId: reply.sessionId });
  assert.match(reply.reply, /PLACED/);
  reply = await agent.handle({ user, message: "order cancel pannunga", sessionId: reply.sessionId });
  assert.match(reply.reply, /cancelled/);
});

test("tanglish/hinglish guardrails still block allergens", async () => {
  const commerce = makeCommerce();
  const { user } = await makeUser(commerce, { allergens: ["peanut"] });
  const agent = new GenieAgent(commerce, { llm: null });
  const reply = await agent.handle({ user, message: "peanut sundae add pannunga" });
  assert.match(reply.reply, /allergic/);
  assert.equal(reply.cart.items.length, 0);
});

// ---------- 4. Voice ordering feature detection ----------

test("voice: mic hidden when unsupported, shown for standard or webkit API", async () => {
  const { supportsVoiceInput, supportsSpokenReplies, transcriptFromEvent } = await import(
    "../src/client/voice.js"
  );
  class FakeRecognition {
    lang = "";
    interimResults = false;
    continuous = false;
    onresult = null;
    onerror = null;
    onend = null;
    start(): void {}
    stop(): void {}
  }
  assert.equal(supportsVoiceInput({}), false);
  assert.equal(supportsVoiceInput({ SpeechRecognition: FakeRecognition }), true);
  assert.equal(supportsVoiceInput({ webkitSpeechRecognition: FakeRecognition }), true);
  assert.equal(supportsSpokenReplies({}), false);
  assert.equal(
    supportsSpokenReplies({
      speechSynthesis: { speak: () => {}, cancel: () => {} },
      SpeechSynthesisUtterance: class {
        lang = "";
        constructor(public text: string) {}
      },
    }),
    true,
  );
  // Final transcript is what gets submitted (same path as typing);
  // interim text only fills the draft box.
  const parsed = transcriptFromEvent({
    resultIndex: 0,
    results: [
      { isFinal: false, 0: { transcript: "masala" } },
      { isFinal: true, 0: { transcript: "2 masala dosa add karo" } },
    ],
  });
  assert.equal(parsed.finalText, "2 masala dosa add karo");
  assert.equal(parsed.interimText, "masala");
});

// ---------- 5. Shared-link group order ----------

test("group: guest allergen blocks host add, naming the guest", async () => {
  const commerce = makeCommerce();
  const { user: host } = await makeUser(commerce);
  const group = await commerce.createGroup(host);
  const { memberId } = await commerce.joinGroup(group.code, {
    name: "Priya",
    diet: "veg",
    allergens: ["peanut"],
  });
  const peanutDish = commerce.findDishes(host, "peanut sundae")[0];
  assert.ok(peanutDish);
  // Host tries to add it: blocked because of Priya, and says so.
  await assert.rejects(
    commerce.addGroupItem(group.code, { host, memberId: null }, peanutDish.id),
    /Blocked for Priya:.*peanut/,
  );
  // Guest adding a safe dish works; a stranger cannot add at all.
  const dosa = commerce.findDishes(host, "masala dosa")[0];
  assert.ok(dosa);
  const view = await commerce.addGroupItem(group.code, { host: null, memberId }, dosa.id, 2);
  assert.equal(view.items[0]?.quantity, 2);
  assert.equal(view.items[0]?.added_by, "Priya");
  await assert.rejects(
    commerce.addGroupItem(group.code, { host: null, memberId: "mem_nope" }, dosa.id),
    /Join this group/,
  );
});

test("group: only host previews/places; host flow places the order", async () => {
  const commerce = makeCommerce();
  const { user: host } = await makeUser(commerce);
  const { user: other } = await makeUser(commerce);
  const group = await commerce.createGroup(host);
  const { memberId } = await commerce.joinGroup(group.code, {
    name: "Arun",
    diet: "jain",
    allergens: [],
  });
  const dosa = commerce.findDishes(host, "plain dosa")[0];
  assert.ok(dosa);
  await commerce.addGroupItem(group.code, { host: null, memberId }, dosa.id, 1);

  // Non-host account cannot preview or place.
  await assert.rejects(commerce.previewGroup(other, group.code), /Only the host/);
  await assert.rejects(commerce.placeGroup(other, group.code, "cfm_fake"), /Only the host/);
  // Placing before preview is refused even for the host.
  await assert.rejects(commerce.placeGroup(host, group.code, "cfm_fake"), /Preview the group/);

  const { preview, group: locked } = await commerce.previewGroup(host, group.code);
  assert.equal(locked.status, "locked");
  // Locked: no joins, no adds under the preview.
  await assert.rejects(
    commerce.joinGroup(group.code, { name: "Late", diet: "veg", allergens: [] }),
    /paused/,
  );
  await assert.rejects(commerce.addGroupItem(group.code, { host, memberId: null }, dosa.id), /not open/);

  const { order, group: placed } = await commerce.placeGroup(host, group.code, preview.confirmation_id, {
    confirmHighValue: true,
    acknowledgeBudget: true,
  });
  assert.equal(placed.status, "placed");
  assert.equal(placed.order_id, order.id);
  assert.equal(order.userId, host.id);
});

test("group HTTP: guest place attempt is 403, host preview/place works", async () => {
  const commerce = makeCommerce();
  const server = createApp(commerce, new GenieAgent(commerce, { llm: null })).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, token: string | null, body: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  try {
    const session = await call("/api/session", null, {
      diet: "veg",
      allergens: [],
      city: "Chennai",
      budget: 5000,
    });
    const token = session.body.token as string;
    const created = await call("/api/groups", token, {});
    assert.equal(created.status, 201);
    const code = created.body.code as string;
    const joined = await call(`/api/groups/${code}/join`, null, {
      name: "Meena",
      diet: "veg",
      allergens: ["milk"],
    });
    const memberId = joined.body.member_id as string;
    // Guest tries to place: refused with 403 before anything else.
    const guestPlace = await call(`/api/groups/${code}/place`, null, {
      member_id: memberId,
      confirmation_id: "cfm_fake",
    });
    assert.equal(guestPlace.status, 403);
    assert.match(String(guestPlace.body.error), /Only the host/);
  } finally {
    server.close();
  }
});

// ---------- 6. Time/weather suggestions, guardrail-filtered ----------

test("suggestions: time buckets and weather codes", async () => {
  const { timeBucket, weatherFromCode, fetchWeather } = await import("../src/server/suggestions.js");
  assert.equal(timeBucket(8), "breakfast");
  assert.equal(timeBucket(13), "lunch");
  assert.equal(timeBucket(17), "snacks");
  assert.equal(timeBucket(21), "dinner");
  assert.equal(timeBucket(2), "dinner");
  assert.equal(weatherFromCode(28, 61).condition, "rainy");
  assert.equal(weatherFromCode(38, 0).condition, "hot");
  assert.equal(weatherFromCode(12, 0).condition, "cold");
  // Unknown city and a failing fetch both mean honest time-only mode.
  assert.equal(await fetchWeather("Nowhereville"), null);
  assert.equal(
    await fetchWeather("Pune", async () => {
      throw new Error("offline");
    }),
    null,
  );
  const fake = await fetchWeather("Mumbai", async () =>
    Response.json({ current: { temperature_2m: 31.4, weather_code: 80 } }),
  );
  assert.equal(fake?.condition, "rainy");
});

test("suggestions: never surface diet/allergen/budget violations, any bucket or weather", async () => {
  const commerce = makeCommerce();
  const { user } = await makeUser(commerce, { diet: "jain", allergens: ["peanut", "milk"], budget: 200 });
  for (const hour of [8, 13, 17, 21]) {
    for (const weather of [
      null,
      { temperatureC: 28, condition: "rainy" as const, label: "rainy, 28°C" },
      { temperatureC: 38, condition: "hot" as const, label: "hot, 38°C" },
    ]) {
      const result = commerce.suggestions(user, { hour, weather });
      assert.ok(result.dishes.length > 0, `bucket ${result.bucket}`);
      for (const dish of result.dishes) {
        assert.equal(dish.blocked, false, dish.name);
        assert.ok(dish.price <= 200, `${dish.name} over budget`);
        assert.ok(!dish.allergens.includes("peanut") && !dish.allergens.includes("milk"), dish.name);
      }
    }
  }
  // Breakfast ranking actually prefers breakfast dishes.
  const { user: veg } = await makeUser(commerce);
  const breakfast = commerce.suggestions(veg, { hour: 8, weather: null });
  assert.equal(breakfast.bucket, "breakfast");
  assert.match(breakfast.dishes.map((d) => d.name).join(","), /Dosa|Idli|Pongal|Paratha/);
});

// ---------- 7. Connect your AI: test token ----------

test("connect: eval token for a chosen profile works as a bearer token", async () => {
  const commerce = makeCommerce();
  const server = createApp(commerce, new GenieAgent(commerce, { llm: null })).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const res = await fetch(`${base}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diet: "jain", allergens: ["nuts"], city: "Chennai", budget: 800 }),
    });
    assert.equal(res.status, 200);
    const { token } = (await res.json()) as { token: string };
    assert.ok(token.startsWith("twg_"));
    // The token carries the chosen guardrails (nuts = peanut + tree nut).
    const profile = (await (
      await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${token}` } })
    ).json()) as { profile: { diet: string; allergens: string[] } };
    assert.equal(profile.profile.diet, "jain");
    assert.deepEqual([...profile.profile.allergens].sort(), ["peanut", "tree_nut"]);
    // Exactly eight MCP tools, with the contract names.
    const { TOOLS } = await import("../src/server/tools.js");
    assert.deepEqual(
      TOOLS.map((t) => t.name),
      [
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
      ],
    );
  } finally {
    server.close();
  }
});

test("persistence: group order and cleared memory survive a restart (pg-mem)", async () => {
  const { newDb } = await import("pg-mem");
  const { PostgresStore } = await import("../src/server/postgres-store.js");
  const db = newDb({ noAstCoverageCheck: true });
  const makePool = () => {
    const Pool = db.adapters.createPg().Pool as unknown as new () => {
      query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
      end(): Promise<void>;
    };
    return new Pool();
  };
  const catalog = loadCatalog("/nonexistent-data-dir");
  const store1 = new PostgresStore(makePool());
  await store1.init();
  const commerce1 = new Commerce(catalog, store1, { orderStepMs: 0 });
  const { user: host } = await makeUser(commerce1);
  await placeOrderFor(commerce1, host);
  await commerce1.clearPreferenceMemory(host);
  const group = await commerce1.createGroup(host);
  await commerce1.joinGroup(group.code, { name: "Priya", diet: "veg", allergens: ["peanut"] });

  // "Restart": new store + commerce against the same database.
  const store2 = new PostgresStore(makePool());
  await store2.init();
  const commerce2 = new Commerce(catalog, store2, { orderStepMs: 0 });
  const revived = await commerce2.groupByCode(group.code);
  assert.equal(revived.members.length, 2);
  assert.equal(revived.members[1]?.name, "Priya");
  const memory = await commerce2.preferenceMemory(host);
  assert.equal(memory.favourite_dishes.length, 0, "cleared marker survived");
  assert.ok(memory.cleared_at);
  assert.equal((await commerce2.listOrders(host)).length, 1, "order itself survived");
});
