import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/server/api.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";

let base = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;

before(async () => {
  const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), {
    orderStepMs: 0,
  });
  server = createApp(commerce).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => server.close());

test("eval token contract: exact shape, unknown allergen rejected", async () => {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "jain", allergens: ["nuts"], city: "Chennai", budget: 800 }),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { token?: string };
  assert.equal(typeof body.token, "string");
  assert.ok((body.token as string).length > 10);

  const bad = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["kryptonite"], city: "Chennai", budget: 800 }),
  });
  assert.equal(bad.status, 400);
  assert.match(((await bad.json()) as { error: string }).error, /don't recognise/);
});

test("chat streams tool calls before text over SSE", async () => {
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "add masala dosa" }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
  const body = await res.text();
  const toolAt = body.indexOf("event: tool_call");
  const textAt = body.indexOf("event: text");
  const doneAt = body.indexOf("event: done");
  assert.ok(toolAt >= 0 && textAt > toolAt && doneAt > textAt, `stream order: ${body.slice(0, 300)}`);
  assert.match(body, /add_to_cart/);
});

test("health and placeholder page respond", async () => {
  const health = (await (await fetch(`${base}/api/health`)).json()) as { ok: boolean };
  assert.equal(health.ok, true);
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Twiggy Genie/);
});

test("web session, profile update keeps token, cart quantity, orders list", async () => {
  const created = (await (
    await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 }),
    })
  ).json()) as { token: string; profile: { diet: string } };
  assert.equal(created.profile.diet, "veg");
  const auth = { Authorization: `Bearer ${created.token}`, "Content-Type": "application/json" };

  const updated = (await (
    await fetch(`${base}/api/profile`, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify({
        diet: "jain",
        allergens: ["peanut"],
        city: "Chennai",
        budget: 600,
        address: "12 Test Street, Chennai",
      }),
    })
  ).json()) as { profile: { diet: string; allergens: string[]; address: string } };
  assert.equal(updated.profile.diet, "jain");
  assert.deepEqual(updated.profile.allergens, ["peanut"]);
  assert.equal(updated.profile.address, "12 Test Street, Chennai");

  // Same token still works after the profile edit.
  const profile = (await (await fetch(`${base}/api/profile`, { headers: auth })).json()) as {
    profile: { budget: number };
  };
  assert.equal(profile.profile.budget, 600);

  const menu = (await (await fetch(`${base}/api/restaurants?limit=1`, { headers: auth })).json()) as {
    restaurants: { restaurant_id: string }[];
  };
  const rid = menu.restaurants[0]?.restaurant_id as string;
  const dishes = (await (await fetch(`${base}/api/restaurants/${rid}/menu`, { headers: auth })).json()) as {
    dishes: { dish_id: string; blocked: boolean }[];
  };
  const safe = dishes.dishes.find((d) => !d.blocked) as { dish_id: string };
  await fetch(`${base}/api/cart/items`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ dish_id: safe.dish_id, quantity: 1 }),
  });
  const cart = (await (
    await fetch(`${base}/api/cart/quantity`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ dish_id: safe.dish_id, quantity: 3 }),
    })
  ).json()) as { items: { quantity: number }[]; total: number };
  assert.equal(cart.items[0]?.quantity, 3);
  assert.ok(cart.total > 0);

  const orders = (await (await fetch(`${base}/api/orders`, { headers: auth })).json()) as {
    orders: unknown[];
  };
  assert.deepEqual(orders.orders, []);

  // Unknown API routes are not swallowed by the SPA fallback.
  const missing = await fetch(`${base}/api/nope`, { headers: auth });
  assert.equal(missing.status, 404);
});

test("hardening: malformed/oversized/unknown API return JSON, never HTML stack", async () => {
  const bad = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{bad json",
  });
  assert.equal(bad.status, 400);
  assert.match(bad.headers.get("content-type") ?? "", /application\/json/);
  assert.doesNotMatch(await bad.text(), /SyntaxError|at JSON/);

  const big = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: [],
      city: "Chennai",
      budget: 500,
      name: "x".repeat(400_000),
    }),
  });
  assert.equal(big.status, 413);
  assert.match(big.headers.get("content-type") ?? "", /application\/json/);

  const missing = await fetch(`${base}/api/nope`);
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get("content-type") ?? "", /application\/json/);
});

test("hardening: input caps and blank chat rejected", async () => {
  const post = (path: string, body: unknown) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal(
    (
      await post("/api/eval/token", {
        diet: "veg",
        allergens: Array(100).fill("peanut"),
        city: "Chennai",
        budget: 500,
      })
    ).status,
    400,
  );
  assert.equal(
    (await post("/api/eval/token", { diet: "veg", allergens: [], city: "Chennai", budget: 1e15 })).status,
    400,
  );
  assert.equal(
    (await post("/api/eval/token", { diet: "veg", allergens: [], city: "x".repeat(500), budget: 500 }))
      .status,
    400,
  );
  assert.equal((await post("/api/chat", { message: "   " })).status, 400);
  assert.equal((await post("/api/chat", { message: "x".repeat(5000) })).status, 400);
});

test("hardening: invalid numeric filters ignored, not empty results", async () => {
  const { token } = (await (
    await fetch(`${base}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diet: "veg", allergens: [], city: "Chennai", budget: 5000 }),
    })
  ).json()) as { token: string };
  const res = await fetch(`${base}/api/restaurants?max_price_for_two=abc&min_rating=xyz`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = (await res.json()) as { restaurants: unknown[] };
  assert.ok(body.restaurants.length > 0);
});
