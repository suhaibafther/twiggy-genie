import assert from "node:assert/strict";
import { test } from "node:test";
import { guaranteeLine } from "../src/client/guarantee.js";
import { GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";

/** Fix round: Masala Junction 18 (R018) has two real "Rava Upma"
 *  dishes, D0427 and D0431, both ₹341 — different ids, so two cart
 *  lines, each with a variant label. Same id twice merges. */

function setup() {
  const commerce = new Commerce(loadCatalog(), new MemoryStore(), { orderStepMs: 0 });
  return { commerce, agent: new GenieAgent(commerce, { llm: null }) };
}

test("cart merge: same dish id twice is one line, quantity 2", async () => {
  const { commerce } = setup();
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 5000 }))
    .user;
  await commerce.addToCart(user, "D0427");
  const cart = await commerce.addToCart(user, "D0427");
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.quantity, 2);
});

test("cart merge: two Rava Upma ids are two labelled lines; preview total = lines + fees + tax", async () => {
  const { commerce, agent } = setup();
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 5000 }))
    .user;
  await commerce.addToCart(user, "D0427", 2);
  const cart = await commerce.addToCart(user, "D0431");
  assert.equal(cart.items.length, 2);
  const labels = cart.items.map((i) => i.variant_label);
  // Meaningful labels from real dataset differences (fix round v2):
  // D0427 is 30 min prep / 3.9 stars, D0431 is 10 min / 4.5 stars.
  assert.equal(labels[0], "30 min prep · 3.9★");
  assert.equal(labels[1], "10 min prep · 4.5★");
  assert.notEqual(labels[0], labels[1]);
  const preview = await commerce.previewOrder(user);
  const lineSum = preview.items.reduce((s, i) => s + i.line_total, 0);
  assert.equal(preview.total, lineSum + preview.delivery_fee + preview.tax);
  assert.equal(preview.subtotal, 341 * 3);
  // Chat preview text carries the variant labels too.
  const r = await agent.handle({ user, message: "checkout" });
  assert.match(r.reply, /Rava Upma \(30 min prep/);
  assert.match(r.reply, /Rava Upma \(10 min prep/);
});

test("hero guarantee: allergy term only when the profile has that allergy", () => {
  const base = {
    name: "Guest",
    address: "Home, Chennai",
    diet: "veg" as const,
    city: "Chennai",
    budget: 500,
  };
  assert.equal(
    guaranteeLine({ ...base, allergens: ["peanut"] }),
    "Your veg diet and peanut allergy are checked before anything goes in your cart.",
  );
  assert.equal(
    guaranteeLine({ ...base, allergens: [] }),
    "Your veg diet is checked before anything goes in your cart.",
  );
  assert.equal(
    guaranteeLine({ ...base, allergens: ["milk"] }),
    "Your veg diet and milk allergy are checked before anything goes in your cart.",
  );
});
