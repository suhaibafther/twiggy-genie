import { GenieAgent } from "./agent.js";
import { createApp } from "./api.js";
import { Commerce } from "./commerce.js";
import { loadCatalog } from "./data.js";
import { createStore } from "./store.js";

/**
 * Boot: load+validate the catalog (official data/ files if present,
 * else the labelled generated seed), open the store (Postgres when
 * DATABASE_URL is set, else memory) and create its schema. Any
 * failure here is fatal and loud — better than serving on bad data
 * or silently losing orders.
 */
async function main(): Promise<void> {
  const catalog = loadCatalog();
  const store = createStore();
  await store.init();
  const commerce = new Commerce(catalog, store);
  // LLM config comes from env only (LLM_API_KEY etc.); without a key
  // Genie runs rule-based and says so in every chat response.
  const agent = new GenieAgent(commerce);
  const app = createApp(commerce, agent);
  const port = Number(process.env.PORT ?? 3000);

  app.listen(port, () => {
    console.log(
      `Twiggy Genie listening on http://localhost:${port} ` +
        `(${catalog.restaurants.length} restaurants, ${catalog.dishes.length} dishes, ` +
        `source: ${catalog.source}, store: ${store.kind}, agent: ${agent.configuredMode}` +
        `${agent.llmModel ? ` (${agent.llmModel})` : ""})`,
    );
  });
}

main().catch((err: unknown) => {
  console.error("Twiggy Genie failed to start:", err);
  process.exit(1);
});
