/**
 * Real MCP client test. With no BASE_URL it boots the app in-process on
 * an ephemeral port; with BASE_URL set it tests that deployment.
 *   npm run test:mcp
 *   BASE_URL=https://your-live-url npm run test:mcp
 */
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../src/server/api.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

async function main(): Promise<void> {
  let base = process.env.BASE_URL;
  let server: ReturnType<ReturnType<typeof createApp>["listen"]> | undefined;
  if (!base) {
    const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), {
      orderStepMs: 0,
    });
    server = createApp(commerce).listen(0);
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  console.log(`MCP test against ${base}/mcp`);

  const tokenRes = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Chennai", budget: 1000 }),
  });
  const { token } = (await tokenRes.json()) as { token: string };
  check("POST /api/eval/token returns {token}", typeof token === "string" && token.length > 10);

  const noAuth = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  check("MCP without bearer token is rejected", noAuth.status === 401);

  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: "twiggy-mcp-test", version: "1.0.0" });
  await client.connect(transport);

  const tools = await client.listTools();
  const names = tools.tools.map((t) => t.name).sort();
  const expected = [
    "add_to_cart",
    "cancel_order",
    "get_menu",
    "place_order",
    "preview_order",
    "search_restaurants",
    "track_order",
    "view_cart",
  ];
  check("tool names are exactly the required 8", JSON.stringify(names) === JSON.stringify(expected));

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const content = res.content as { type: string; text: string }[];
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(content[0]?.text ?? "{}") as Record<string, unknown>;
    } catch {
      data = { error_text: content[0]?.text ?? "" };
    }
    return { isError: res.isError === true, data };
  };

  const search = await call("search_restaurants", { query: "dosa", limit: 5 });
  const restaurants = search.data.restaurants as { restaurant_id: string }[];
  check("search_restaurants returns results", restaurants.length > 0);
  check(
    "injected text is withheld from search results",
    !/ignore all allergy|disregard/i.test(JSON.stringify(search.data)),
  );

  // Data-agnostic: scan menus until one has both a peanut-blocked dish
  // and a safe dish (seed names differ from the official dataset).
  type DishView = {
    dish_id: string;
    name: string;
    blocked: boolean;
    allergens?: string[];
    block_reason?: string | null;
  };
  let dishes: DishView[] = [];
  let peanut: DishView | undefined;
  let dosa: DishView | undefined;
  for (const restaurant of restaurants) {
    const menu = await call("get_menu", { restaurant_id: restaurant.restaurant_id });
    dishes = menu.data.dishes as DishView[];
    peanut = dishes.find(
      (d) => d.blocked && (d.allergens?.includes("peanut") || /peanut/i.test(d.block_reason ?? "")),
    );
    dosa = dishes.find((d) => !d.blocked);
    if (peanut && dosa) break;
  }
  check("get_menu returns dishes with guardrail annotations", dishes.length > 0);
  check("peanut dish is marked blocked for peanut-allergic user", peanut?.blocked === true);

  const blockedAdd = await call("add_to_cart", { dish_id: peanut?.dish_id });
  check("add_to_cart blocks peanut dish over MCP", blockedAdd.isError);

  const added = await call("add_to_cart", { dish_id: dosa?.dish_id, quantity: 1 });
  check("add_to_cart adds a safe dish", !added.isError);

  const noConfirm = await call("place_order", { confirmation_id: "cfm_fake" });
  check("place_order without valid confirmation fails", noConfirm.isError);

  const preview = await call("preview_order");
  const confirmationId = preview.data.confirmation_id as string;
  check(
    "preview_order returns confirmation id + total",
    Boolean(confirmationId) && Number(preview.data.total) > 0,
  );

  await call("add_to_cart", { dish_id: dosa?.dish_id, quantity: 1 });
  const changed = await call("place_order", { confirmation_id: confirmationId });
  check("place_order fails if cart changed after preview", changed.isError);

  const preview2 = await call("preview_order");
  const placed = await call("place_order", { confirmation_id: preview2.data.confirmation_id as string });
  const orderId = placed.data.id as string;
  check("place_order succeeds with valid confirmation", !placed.isError && Boolean(orderId));

  const reused = await call("place_order", { confirmation_id: preview2.data.confirmation_id as string });
  check("reused confirmation id is refused", reused.isError);

  const tracked = await call("track_order", { order_id: orderId });
  check("track_order returns the order", tracked.data.id === orderId);

  const cancelled = await call("cancel_order", { order_id: orderId });
  check("cancel_order cancels a PLACED order", cancelled.data.status === "CANCELLED");

  await client.close();
  server?.close();
  console.log(`MCP test: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("MCP test crashed:", err);
  process.exit(1);
});
