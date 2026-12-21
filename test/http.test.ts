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
