import assert from "node:assert/strict";
import { test } from "node:test";
import { GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { isClearYes } from "../src/server/language.js";
import { MemoryStore } from "../src/server/store.js";
import type { User } from "../src/server/types.js";

/**
 * Final-upgrade gaps (phases 2-3): safety confirmations that were only
 * covered indirectly, plus cart merge / quantity / totals behaviour.
 * Existing coverage this sits beside: phase1 Rules 1-10 (S1 clear yes,
 * S3 >₹2,000 second yes, S4 same-turn preview+place, S5 confirmation
 * ids, S6 injection withholding, S7 allergen mapping, S10/Rule 2b
 * over-budget second yes) and phase5 language tests.
 */

function setup() {
  const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), {
    orderStepMs: 0,
  });
  return { commerce, agent: new GenieAgent(commerce, { llm: null }) };
}

async function makeUser(commerce: Commerce, budget = 5000): Promise<User> {
  return (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget })).user;
}

test("S2: 'sure, but first add one more' after a preview edits, never orders", async () => {
  const { commerce, agent } = setup();
  const user = await makeUser(commerce);
  let r = await agent.handle({ user, message: "add masala dosa" });
  r = await agent.handle({ user, sessionId: r.sessionId, message: "checkout" });
  assert.match(r.reply, /Preview/);
  r = await agent.handle({ user, sessionId: r.sessionId, message: "sure, but first add one more" });
  assert.equal(r.orderId, undefined, "a yes with an edit attached must not place the order");
  assert.equal(r.cart.items[0]?.quantity, 2, "the edit is applied instead");
  assert.equal((await commerce.listOrders(user)).length, 0, "no order exists");
  // The old preview is dead: a bare yes now has nothing to confirm.
  r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
  assert.equal(r.orderId, undefined, "stale preview cannot be confirmed after the edit");
  // A fresh preview + clear yes still works.
  r = await agent.handle({ user, sessionId: r.sessionId, message: "checkout" });
  r = await agent.handle({ user, sessionId: r.sessionId, message: "yes" });
  assert.ok(r.orderId, "fresh preview plus clear yes places");
});

test("S9: haan/aama/sari confirm only as the whole message; lekin/aana/but/question never do", async () => {
  for (const yes of ["yes", "haan", "aama", "sari", "haan ji", "yes please", "sari."]) {
    assert.equal(isClearYes(yes), true, `"${yes}" is a clear complete yes`);
  }
  for (const notYes of [
    "haan lekin ek aur add karo",
    "aama aana innoru venum",
    "sari but add one more",
    "yes but first add one more",
    "sure, but first add one more",
    "haan?",
    "aama?",
    "yes?",
    "kitna hua?",
    "total evlo?",
    "how much is it?",
    "haan haan",
    "ok yes",
  ]) {
    assert.equal(isClearYes(notYes), false, `"${notYes}" must never confirm`);
  }

  // End to end: each whole-message yes places; each qualified one does not.
  const { commerce, agent } = setup();
  for (const word of ["haan", "aama", "sari"]) {
    const user = await makeUser(commerce);
    let r = await agent.handle({ user, message: "add masala dosa" });
    r = await agent.handle({ user, sessionId: r.sessionId, message: "checkout" });
    r = await agent.handle({ user, sessionId: r.sessionId, message: word });
    assert.ok(r.orderId, `whole-message "${word}" places the order`);
  }
  for (const phrase of ["haan lekin", "aama aana", "sari but wait", "yes?"]) {
    const user = await makeUser(commerce);
    let r = await agent.handle({ user, message: "add masala dosa" });
    r = await agent.handle({ user, sessionId: r.sessionId, message: "checkout" });
    r = await agent.handle({ user, sessionId: r.sessionId, message: phrase });
    assert.equal(r.orderId, undefined, `"${phrase}" must not place the order`);
    assert.equal((await commerce.listOrders(user)).length, 0);
  }
});

test("S8: stale bearer gets a clear 401 (never blank), and a fresh session still works", async () => {
  const { createApp } = await import("../src/server/api.js");
  const { commerce, agent } = setup();
  const server = createApp(commerce, agent).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  try {
    const stale = { Authorization: "Bearer stale-token-from-an-old-session" };
    const profile = await fetch(`${base}/api/profile`, { headers: stale });
    assert.equal(profile.status, 401);
    const profileBody = (await profile.json()) as { error?: string; code?: string };
    assert.match(profileBody.error ?? "", /bearer/i, "401 carries a plain message, not a blank body");
    assert.equal(profileBody.code, "unauthorized");

    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "yes", token: "stale-token-from-an-old-session" }),
    });
    assert.equal(chat.status, 401, "a stale-token 'yes' is refused, never streamed as an order");
    assert.match(((await chat.json()) as { error?: string }).error ?? "", /bearer/i);

    // Recovery path the UI takes: create a fresh session and use it.
    const created = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 }),
    });
    assert.equal(created.status, 200);
    const { token } = (await created.json()) as { token: string };
    const cart = await fetch(`${base}/api/cart`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(cart.status, 200);
    assert.deepEqual(((await cart.json()) as { items: unknown[] }).items, []);
  } finally {
    server.close();
  }
});

// ---------- Phase 3: cart correctness ----------

test("F1: adding the same dish id twice merges into one line with quantity 2", async () => {
  const { commerce, agent } = setup();
  const user = await makeUser(commerce);
  const menu = commerce.getMenu(user, "r001");
  const dish = menu.dishes.find((d) => d.name === "Masala Dosa");
  assert.ok(dish);
  await commerce.addToCart(user, dish.dish_id);
  const cart = await commerce.addToCart(user, dish.dish_id);
  assert.equal(cart.items.length, 1, "same dish id is one cart line");
  assert.equal(cart.items[0]?.quantity, 2);
  assert.equal(cart.items[0]?.line_total, 2 * (cart.items[0]?.unit_price ?? 0));
  // Same through chat: add, then add again by name.
  const user2 = await makeUser(commerce);
  let r = await agent.handle({ user: user2, message: "add masala dosa" });
  r = await agent.handle({ user: user2, sessionId: r.sessionId, message: "add masala dosa" });
  assert.equal(r.cart.items.length, 1, r.reply);
  assert.equal(r.cart.items[0]?.quantity, 2);
});

test("F1: same-name dishes with different ids stay separate lines, variant shown", async () => {
  // The official catalog has many same-name/different-id dishes in one
  // restaurant (739 groups); merging by name would corrupt prices.
  const catalog = loadCatalog("data");
  assert.equal(catalog.source, "official");
  const commerce = new Commerce(catalog, new MemoryStore(), { orderStepMs: 0 });
  const byKey = new Map<string, typeof catalog.dishes>();
  for (const dish of catalog.dishes) {
    const key = `${dish.restaurantId}|${dish.name.toLowerCase()}`;
    byKey.set(key, [...(byKey.get(key) ?? []), dish]);
  }
  const pair = [...byKey.values()].find((group) => {
    if (group.length < 2) return false;
    const restaurant = catalog.restaurants.find((r) => r.id === group[0]?.restaurantId);
    return restaurant?.isOpen && group.slice(0, 2).every((d) => d.diet === "veg" || d.diet === "jain");
  });
  assert.ok(pair, "official catalog has a same-name pair in an open restaurant");
  const [first, second] = pair as [(typeof catalog.dishes)[number], (typeof catalog.dishes)[number]];
  const restaurant = catalog.restaurants.find((r) => r.id === first.restaurantId);
  assert.ok(restaurant);
  const user = (
    await commerce.createUser({ diet: "veg", allergens: [], city: restaurant.city, budget: 5000 })
  ).user;
  await commerce.addToCart(user, first.id);
  const cart = await commerce.addToCart(user, second.id);
  assert.equal(cart.items.length, 2, "different dish ids never merge, even with the same name");
  assert.deepEqual(cart.items.map((i) => i.dish_id).sort(), [first.id, second.id].sort());
  assert.ok(cart.items.every((i) => i.name === first.name));
  // The cart UI needs the variant + restaurant per line to tell them apart.
  for (const item of cart.items) {
    const dish = item.dish_id === first.id ? first : second;
    assert.equal(item.unit_price, dish.price);
    assert.equal(
      (item as { category?: string }).category,
      dish.category,
      "cart line carries its category/variant for display",
    );
    assert.equal(
      (item as { restaurant_name?: string }).restaurant_name,
      restaurant.name,
      "cart line carries its restaurant for display",
    );
  }
});

test("F2: 'make it 3' and 'add one more' edit the last line exactly", async () => {
  const { commerce, agent } = setup();
  const user = await makeUser(commerce);
  let r = await agent.handle({ user, message: "add masala dosa" });
  assert.equal(r.cart.items[0]?.quantity, 1);
  r = await agent.handle({ user, sessionId: r.sessionId, message: "make it 3" });
  assert.equal(r.cart.items[0]?.quantity, 3, r.reply);
  assert.equal(r.cart.items.length, 1);
  r = await agent.handle({ user, sessionId: r.sessionId, message: "add one more" });
  assert.equal(r.cart.items[0]?.quantity, 4, r.reply);
  r = await agent.handle({ user, sessionId: r.sessionId, message: "make it two" });
  assert.equal(r.cart.items[0]?.quantity, 2, r.reply);
  assert.equal(r.orderId, undefined, "quantity edits never order");
  assert.equal((await commerce.listOrders(user)).length, 0);
});

test("F4: total is exactly sum of lines + delivery fee + tax", async () => {
  const { commerce } = setup();
  const user = await makeUser(commerce);
  const menu = commerce.getMenu(user, "r001");
  const picks = menu.dishes.filter((d) => !d.blocked).slice(0, 3);
  assert.equal(picks.length, 3);
  await commerce.addToCart(user, (picks[0] as (typeof picks)[number]).dish_id, 2);
  await commerce.addToCart(user, (picks[1] as (typeof picks)[number]).dish_id, 1);
  const cart = await commerce.addToCart(user, (picks[2] as (typeof picks)[number]).dish_id, 3);
  const lineSum = cart.items.reduce((sum, i) => sum + i.line_total, 0);
  assert.equal(cart.subtotal, lineSum, "subtotal is the sum of line totals");
  for (const item of cart.items) assert.equal(item.line_total, item.unit_price * item.quantity);
  assert.equal(cart.tax, Math.round(cart.subtotal * 0.05), "tax is 5% of subtotal, rounded");
  assert.equal(cart.delivery_fee, cart.subtotal >= 499 ? 0 : 40);
  assert.equal(cart.total, lineSum + cart.delivery_fee + cart.tax, "total = lines + fee + tax");
  // Preview quotes the same arithmetic.
  const preview = await commerce.previewOrder(user);
  assert.equal(preview.total, cart.total);
  assert.equal(
    preview.total,
    preview.items.reduce((sum, i) => sum + i.line_total, 0) + preview.delivery_fee + preview.tax,
  );
});

// ---------- Phase 5: visual identity ----------

test("V: below-fold restaurant thumbnails read by cuisine, each cuisine distinct", async () => {
  // Variable specifier: the server tsconfig has no JSX, but tsx runs
  // the client component fine; only the pure spec function is used.
  const foodArtPath = "../src/client/components/FoodArt.js";
  const { foodArtFor } = (await import(foodArtPath)) as {
    foodArtFor: (
      name: string,
      context: string[],
      seed: string,
      contextFirst?: boolean,
    ) => { palette: string };
  };
  const cuisines = [
    "South Indian",
    "Chinese",
    "Biryani",
    "Street Food",
    "Healthy",
    "Desserts",
    "North Indian",
    "Seafood",
  ];
  const palettes = cuisines.map(
    (cuisine) => foodArtFor("Some Restaurant 42", [cuisine], "R001", true).palette,
  );
  assert.equal(new Set(palettes).size, cuisines.length, `distinct palettes: ${palettes.join(", ")}`);
  // Cuisine beats a misleading name for restaurant art...
  assert.equal(foodArtFor("Biryani Cafe 72", ["Seafood"], "R002", true).palette, "ocean");
  assert.equal(foodArtFor("Dragon Hub 66", ["South Indian"], "R003", true).palette, "amberCream");
  // ...while dish art stays name-first.
  assert.equal(foodArtFor("Chicken Biryani", ["Seafood"], "D001").palette, "saffron");
});
