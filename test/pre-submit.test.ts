import assert from "node:assert/strict";
import { test } from "node:test";
import { TOOLS } from "../src/server/tools.js";

/**
 * Pre-submit regression (26 Dec 2026). Live chat: "add 1 masala dosa
 * under 300 rupees" made the model set max_price_for_two=300 (a
 * restaurant price band, minimum ₹400) and cuisine="veg", so every
 * search returned empty, it re-searched until the tool-round cap, and
 * the turn fell back. The tool schema now tells the model what those
 * filters mean; this test pins that guidance.
 */
test("pre-submit: search filters warn against dish-budget and diet-word misuse", () => {
  const search = TOOLS.find((t) => t.name === "search_restaurants");
  assert.ok(search);
  const shape = search.inputSchema as Record<
    string,
    { description?: string; unwrap?: () => { description?: string } }
  >;
  const describe = (field: string) => shape[field]?.description ?? shape[field]?.unwrap?.().description ?? "";
  assert.match(describe("max_price_for_two"), /NOT a dish or order budget/);
  assert.match(describe("cuisine"), /Never a diet word/);
});
