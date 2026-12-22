import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cartLineText } from "../src/client/cart-line.js";
import { guaranteeLine } from "../src/client/guarantee.js";
import { GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";

/** Fix rounds: Masala Junction 18 (R018) has two real "Rava Upma"
 *  dishes, D0427 and D0431, both ₹341 — different ids, so two cart
 *  lines. Same id twice merges. Fix round v3: the dataset fields
 *  for D0427/D0431 differ only in prep_minutes (30/10) and rating
 *  (3.9/4.5); spice, price, allergens and diet are identical and
 *  there is no portion/size/variant/description field, so cart
 *  lines carry no invented label and no prep/rating text. */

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

test("cart merge: two Rava Upma ids stay two lines, no prep/rating in cart or preview", async () => {
  const { commerce, agent } = setup();
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 5000 }))
    .user;
  await commerce.addToCart(user, "D0427", 2);
  const cart = await commerce.addToCart(user, "D0431");
  assert.equal(cart.items.length, 2, "different ids never merge by name");
  assert.equal(cart.restaurant_name, "Masala Junction 18", "restaurant named once, in the header");
  // No usable distinguishing field (only prep/rating differ, and
  // those are banned from the cart), so no invented label.
  assert.deepEqual(
    cart.items.map((i) => i.variant_label),
    [null, null],
  );
  // A cart line shows at most name, label, unit price.
  for (const item of cart.items) {
    const text = cartLineText(item);
    assert.ok(text.length <= 3, `cart line text: ${text.join(" | ")}`);
    assert.deepEqual(text, ["Rava Upma", "₹341 each"]);
    assert.doesNotMatch(text.join(" "), /prep|★|Masala|South Indian/);
  }
  const preview = await commerce.previewOrder(user);
  const lineSum = preview.items.reduce((s, i) => s + i.line_total, 0);
  assert.equal(preview.total, lineSum + preview.delivery_fee + preview.tax);
  assert.equal(preview.subtotal, 341 * 3);
  // Chat preview is consistent: quantities and unit price, no prep/rating.
  const r = await agent.handle({ user, message: "checkout" });
  assert.match(r.reply, /2 × Rava Upma \(₹341 each\)/);
  assert.match(r.reply, /1 × Rava Upma \(₹341 each\)/);
  assert.doesNotMatch(r.reply, /min prep|3\.9★|4\.5★/);
});

test("cart labels: same-name dishes with different spice get distinct labels", async () => {
  const { commerce } = setup();
  // Chaat Hub 1 (R001, Bengaluru): Idli Sambar (Regular) D0013
  // spice 0 and D0022 spice 1, both ₹286 — a real dataset field.
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 }))
    .user;
  await commerce.addToCart(user, "D0013");
  const cart = await commerce.addToCart(user, "D0022");
  assert.equal(cart.items.length, 2);
  assert.deepEqual(
    cart.items.map((i) => i.variant_label),
    ["spice 0/5", "spice 1/5"],
  );
  for (const item of cart.items) assert.ok(cartLineText(item).length <= 3);
});

test("cart bar clearance: --cart-bar-h drives bar height and content padding", () => {
  const css = readFileSync(new URL("../src/client/styles.css", import.meta.url), "utf8");
  assert.match(css, /--cart-bar-h:\s*66px/);
  assert.match(css, /\.mobile-cart-bar\s*\{\s*min-height:\s*calc\(var\(--cart-bar-h\) - 10px\)/);
  assert.match(css, /padding-bottom:\s*calc\(var\(--cart-bar-h\) \+ 16px\)/);
  assert.match(css, /scroll-padding-bottom:\s*calc\(var\(--cart-bar-h\) \+ 16px/);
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

test("track/cancel after placing is deterministic in every mode", async () => {
  const { commerce, agent } = setup();
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 5000 }))
    .user;
  await commerce.addToCart(user, "D0001");
  const preview = await agent.handle({ user, message: "checkout" });
  const placed = await agent.handle({ user, message: "yes", sessionId: preview.sessionId });
  assert.match(placed.reply, /Order placed/);
  const tracked = await agent.handle({ user, message: "track my order", sessionId: preview.sessionId });
  assert.match(tracked.reply, /^Order ord_\w+ is /);
  const cancelled = await agent.handle({
    user,
    message: "cancel my order",
    sessionId: preview.sessionId,
  });
  assert.match(cancelled.reply, /is cancelled/);
});
