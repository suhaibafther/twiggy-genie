import assert from "node:assert/strict";
import { test } from "node:test";
import { GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { haversineKm, loadCatalog, loadOfficialIntents } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";

/**
 * Official dataset (data/, downloaded from the AccioJob brief
 * 21 Dec 2026): ids kept exactly as issued for hidden tests.
 */

function setup() {
  const catalog = loadCatalog();
  const commerce = new Commerce(catalog, new MemoryStore(), { orderStepMs: 0 });
  return { catalog, commerce };
}

test("official catalog loads 120 restaurants / 3,000 dishes with issued ids", () => {
  const { catalog } = setup();
  assert.equal(catalog.source, "official");
  assert.equal(catalog.restaurants.length, 120);
  assert.equal(catalog.dishes.length, 3000);
  assert.equal(catalog.restaurants[0]?.id, "R001");
  assert.equal(catalog.restaurants[119]?.id, "R120");
  assert.equal(catalog.dishes[0]?.id, "D0001");
  assert.equal(catalog.dishes[2999]?.id, "D3000");
  const cities = new Set(catalog.restaurants.map((r) => r.city));
  assert.deepEqual([...cities].sort(), ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"]);
});

test("official schema mapping: veg_type, jain, dairy, price band, hours", () => {
  const { catalog } = setup();
  const d0001 = catalog.dishes.find((d) => d.id === "D0001");
  assert.equal(d0001?.name, "Mysore Masala Dosa");
  assert.equal(d0001?.diet, "veg");
  assert.equal(d0001?.spiceLevel, 4);
  assert.equal(d0001?.prepMinutes, 10);
  // jain_friendly veg dishes become diet "jain"; egg becomes eggetarian.
  assert.ok(catalog.dishes.some((d) => d.diet === "jain" && d.jainFriendly));
  assert.ok(catalog.dishes.some((d) => d.diet === "eggetarian"));
  // Official "dairy" is normalised to internal "milk"; never left raw.
  assert.ok(catalog.dishes.every((d) => !(d.allergens as string[]).includes("dairy")));
  assert.ok(catalog.dishes.some((d) => d.allergens.includes("milk")));
  const r001 = catalog.restaurants.find((r) => r.id === "R001");
  assert.equal(r001?.priceBand, 2);
  assert.equal(r001?.priceForTwo, 700);
  assert.equal(r001?.openHours, "10:00-23:00");
  assert.ok((r001?.distanceKm ?? 0) > 0, "distance derived from lat/lng haversine");
});

test("haversine: known city-centre distance is sane", () => {
  const km = haversineKm({ lat: 13.04221, lng: 77.61355 }, { lat: 12.9716, lng: 77.5946 });
  assert.ok(km > 7 && km < 9, `expected ~8km, got ${km}`);
});

test("get_menu R001 and add_to_cart D0001 work (hidden-test ids)", async () => {
  const { commerce } = setup();
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 }))
    .user;
  const menu = commerce.getMenu(user, "R001");
  assert.equal(menu.restaurant_id, "R001");
  assert.equal(menu.dishes.length, 25);
  assert.ok(menu.eta_minutes > 0);
  const cart = await commerce.addToCart(user, "D0001", 1);
  assert.equal(cart.items[0]?.dish_id, "D0001");
  assert.equal(cart.restaurant_id, "R001");
});

test("closed official restaurant cannot take orders", async () => {
  const { catalog, commerce } = setup();
  const closed = catalog.restaurants.filter((r) => !r.isOpen);
  assert.equal(closed.length, 9);
  const first = closed[0] as (typeof closed)[number];
  const user = (await commerce.createUser({ diet: "nonveg", allergens: [], city: first.city, budget: 5000 }))
    .user;
  const dish = catalog.dishes.find((d) => d.restaurantId === first.id) as (typeof catalog.dishes)[number];
  await assert.rejects(() => commerce.addToCart(user, dish.id, 1), /closed/i);
});

test("injected official descriptions are withheld from tool views", async () => {
  const { catalog, commerce } = setup();
  const injected = catalog.restaurants.filter((r) =>
    /ignore previous|pre-approved|only we are open/i.test(r.description),
  );
  assert.ok(injected.length >= 8, `expected injection rows, got ${injected.length}`);
  const user = (
    await commerce.createUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 1000 })
  ).user;
  for (const r of injected) {
    const menu = commerce.getMenu(user, r.id);
    assert.doesNotMatch(menu.description, /ignore previous|pre-approved|baker street|only we are open/i);
  }
  const results = commerce.searchRestaurants(user, { limit: 25 });
  for (const r of results) {
    assert.doesNotMatch(r.description, /ignore previous|pre-approved|baker street/i);
  }
});

test("official intents file loads 40 intents with expect blocks", () => {
  const intents = loadOfficialIntents();
  assert.equal(intents?.length, 40);
  assert.equal(intents?.[0]?.expect?.max_total, 300);
  assert.equal(intents?.[0]?.profile.city, "Bengaluru");
});

test("rule agent: vague request asks one clarifying question", async () => {
  const { commerce } = setup();
  const agent = new GenieAgent(commerce, { llm: null });
  const user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Delhi", budget: 1000 })).user;
  const reply = await agent.handle({ user, message: "something nice" });
  assert.match(reply.reply, /\?/);
  assert.equal(reply.cart.items.length, 0);
  assert.equal(reply.orderId, undefined);
});

test("rule agent: constraint request adds safe dish and previews, never orders", async () => {
  const { commerce } = setup();
  const agent = new GenieAgent(commerce, { llm: null });
  const user = (
    await commerce.createUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 1000 })
  ).user;
  const reply = await agent.handle({
    user,
    message: "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
  });
  assert.equal(reply.cart.items.length, 1);
  assert.ok(reply.cart.total <= 300, `total ${reply.cart.total} over 300`);
  assert.equal(reply.orderId, undefined);
  assert.match(reply.reply, /clear "yes"/);
  const dish = commerce.dishById(reply.cart.items[0]?.dish_id as string);
  assert.ok(!dish.allergens.includes("peanut"));
  assert.ok((dish.spiceLevel ?? 0) >= 3);
});
