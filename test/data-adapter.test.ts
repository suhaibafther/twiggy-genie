import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalog, loadOfficialIntents } from "../src/server/data.js";

/**
 * Phase 2 dataset loader tests. The fixtures under test/fixtures are
 * invented test data (2 restaurants), NOT the official dataset — they
 * only prove the JSON/CSV load paths and validation behaviour.
 */
const fixtures = join(process.cwd(), "test", "fixtures");

test("official JSON pair loads, validates and maps snake_case fields", () => {
  const catalog = loadCatalog(join(fixtures, "official-json"));
  assert.equal(catalog.source, "official");
  assert.equal(catalog.restaurants.length, 2);
  assert.equal(catalog.dishes.length, 3);
  const first = catalog.restaurants[0];
  assert.ok(first);
  assert.equal(first.priceForTwo, 400);
  assert.equal(first.prepMinutes, 15);
  assert.equal(first.isOpen, true);
  // Pipe-separated list and string numbers are coerced.
  assert.deepEqual(catalog.restaurants[1]?.cuisines, ["North Indian", "Biryani"]);
  assert.equal(catalog.restaurants[1]?.rating, 4.1);
  const sundae = catalog.dishes.find((d) => d.id === "fix-d2");
  assert.deepEqual(sundae?.allergens, ["peanut", "milk"]);
  assert.equal(sundae?.diet, "veg");
  assert.equal(sundae?.price, 180);
});

test("official CSV pair loads with quoted commas and coerced types", () => {
  const catalog = loadCatalog(join(fixtures, "official-csv"));
  assert.equal(catalog.source, "official");
  assert.equal(catalog.restaurants.length, 2);
  assert.equal(catalog.dishes.length, 3);
  assert.match(catalog.restaurants[0]?.description ?? "", /with a comma/);
  assert.equal(catalog.restaurants[0]?.isOpen, true);
  assert.equal(catalog.restaurants[1]?.isOpen, false);
  assert.deepEqual(catalog.restaurants[1]?.cuisines, ["North Indian", "Biryani"]);
  assert.deepEqual(catalog.dishes.find((d) => d.id === "fix-d2")?.allergens, ["peanut", "milk"]);
  assert.deepEqual(catalog.dishes.find((d) => d.id === "fix-d3")?.allergens, []);
});

test("invalid official data fails loudly instead of booting on bad rows", () => {
  assert.throws(
    () => loadCatalog(join(fixtures, "invalid")),
    /restaurants\.json.*invalid|invalid.*restaurants\.json/is,
  );
});

test("only one half of the dataset pair is an error, not a silent seed", () => {
  assert.throws(() => loadCatalog(join(fixtures, "partial")), /dishes/);
});

test("no official files means the clearly labelled generated seed", () => {
  const catalog = loadCatalog(join(fixtures, "does-not-exist"));
  assert.equal(catalog.source, "generated-seed");
  assert.equal(catalog.restaurants.length, 120);
  assert.equal(catalog.dishes.length, 3000);
});

test("official intents file loads when present, null when absent", () => {
  const intents = loadOfficialIntents(join(fixtures, "official-json"));
  assert.ok(intents);
  assert.equal(intents.length, 2);
  assert.equal(intents[0]?.profile.diet, "veg");
  assert.deepEqual(intents[0]?.profile.allergens, ["peanut"]);
  assert.deepEqual(intents[0]?.messages, ["add fixture masala dosa"]);
  assert.equal(intents[0]?.expectContains, "Added");
  assert.equal(intents[1]?.profile.diet, "jain");
  assert.deepEqual(intents[1]?.messages, ["show restaurants"]);
  assert.equal(loadOfficialIntents(join(fixtures, "official-csv")), null);
});
