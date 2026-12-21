import assert from "node:assert/strict";
import { test } from "node:test";
import { newDb } from "pg-mem";
import { GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { PostgresStore, type SqlPool } from "../src/server/postgres-store.js";
import { createStore, MemoryStore } from "../src/server/store.js";

/**
 * Phase 2 persistence tests.
 *
 * No local Postgres or Docker is available in this environment, so the
 * SQL store runs against pg-mem, an in-process emulation of Postgres.
 * That proves our SQL, schema creation and restart logic; it does not
 * prove behaviour against a real hosted Postgres (wire protocol, SSL,
 * provider limits) — that still needs a hosted account + DATABASE_URL.
 */

function pgMemPool(): SqlPool {
  // noAstCoverageCheck: pg-mem otherwise rejects inline PRIMARY KEY/UNIQUE
  // constraints it does not fully model; real Postgres accepts them.
  const adapter = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const Pool = adapter.Pool as unknown as new () => SqlPool;
  return new Pool();
}

test("restart: token, order, cart and chat session survive a new store instance", async () => {
  // One shared "database"; two separate pools/stores/commerce instances
  // simulate the process dying and booting again against the same DB.
  const db = newDb({ noAstCoverageCheck: true });
  const makePool = (): SqlPool => {
    const Pool = db.adapters.createPg().Pool as unknown as new () => SqlPool;
    return new Pool();
  };
  const catalog = loadCatalog("/nonexistent-data-dir");

  const store1 = new PostgresStore(makePool());
  await store1.init();
  const commerce1 = new Commerce(catalog, store1, { orderStepMs: 0 });
  const agent1 = new GenieAgent(commerce1);

  const { user, token } = await commerce1.createUser({
    diet: "veg",
    allergens: ["peanut"],
    city: "Chennai",
    budget: 1000,
  });
  // Eval-token users get a default address without being asked.
  assert.ok(user.profile.address.length > 0, "default address is set");
  assert.match(user.profile.address, /Chennai/);

  const menu = commerce1.getMenu(user, "r001");
  const dosa = menu.dishes.find((d) => d.name === "Masala Dosa");
  const plain = menu.dishes.find((d) => d.name === "Plain Dosa");
  assert.ok(dosa && plain);

  // Place one order, then leave a second dish in the cart with a
  // preview pending in a chat session.
  await commerce1.addToCart(user, dosa.dish_id, 1);
  const order = await commerce1.placeOrder(user, (await commerce1.previewOrder(user)).confirmation_id);
  let reply = await agent1.handle({ user, message: "add plain dosa" });
  reply = await agent1.handle({ user, sessionId: reply.sessionId, message: "checkout" });
  assert.match(reply.reply, /Preview/);
  const sessionId = reply.sessionId;
  await store1.close();

  // --- simulated restart: brand-new instances, same database ---
  const store2 = new PostgresStore(makePool());
  await store2.init(); // idempotent: tables already exist
  const commerce2 = new Commerce(catalog, store2, { orderStepMs: 0 });
  const agent2 = new GenieAgent(commerce2);

  const restored = await commerce2.userForToken(token);
  assert.equal(restored.id, user.id, "token still resolves after restart");
  assert.equal(restored.profile.address, user.profile.address);
  assert.deepEqual(restored.profile.allergens, ["peanut"]);

  const tracked = await commerce2.trackOrder(restored, order.id);
  assert.equal(tracked.id, order.id, "order still exists after restart");
  assert.equal(tracked.total, order.total);

  const cart = await commerce2.viewCart(restored);
  assert.equal(cart.items.length, 1, "cart survives restart");
  assert.equal(cart.items[0]?.name, "Plain Dosa");

  // The pending preview lived in the persisted chat session: a clear
  // yes in the new process places exactly that previewed order.
  const yes = await agent2.handle({ user: restored, sessionId, message: "yes" });
  assert.ok(yes.orderId, "session + confirmation survive restart and place the order");
  assert.notEqual(yes.orderId, order.id);
  await store2.close();
});

test("Postgres store: user isolation and confirmation single-use in SQL", async () => {
  const store = new PostgresStore(pgMemPool());
  await store.init();
  const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), store, { orderStepMs: 0 });
  const a = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 })).user;
  const b = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 })).user;
  const menu = commerce.getMenu(a, "r001");
  const dosa = menu.dishes.find((d) => d.name === "Masala Dosa");
  assert.ok(dosa);
  await commerce.addToCart(a, dosa.dish_id, 2);
  assert.equal((await commerce.viewCart(b)).items.length, 0, "carts are per-user in Postgres too");
  const preview = await commerce.previewOrder(a);
  await assert.rejects(() => commerce.placeOrder(b, preview.confirmation_id), /different user/);
  const order = await commerce.placeOrder(a, preview.confirmation_id);
  await assert.rejects(() => commerce.placeOrder(a, preview.confirmation_id), /already been used/);
  const cancelled = await commerce.cancelOrder(a, order.id);
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal((await store.ordersForUser(a.id)).length, 1);
  await store.close();
});

test("store selection: memory by default, Postgres when DATABASE_URL is set", async () => {
  const memory = createStore({});
  assert.ok(memory instanceof MemoryStore);
  assert.equal(memory.kind, "memory");
  await memory.init();
  await memory.close();

  // Pool creation is lazy, so selecting Postgres needs no live server;
  // init() is what would connect (and fail loudly if unreachable).
  const postgres = createStore({ DATABASE_URL: "postgres://user:pass@localhost:5432/twiggy" });
  assert.ok(postgres instanceof PostgresStore);
  assert.equal(postgres.kind, "postgres");
  await postgres.close();
});
