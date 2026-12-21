import { createApp } from "./api.js";
import { Commerce } from "./commerce.js";
import { loadCatalog } from "./data.js";
import { MemoryStore } from "./store.js";

const catalog = loadCatalog();
const commerce = new Commerce(catalog, new MemoryStore());
const app = createApp(commerce);
const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  console.log(
    `Twiggy Genie listening on http://localhost:${port} ` +
      `(${catalog.restaurants.length} restaurants, ${catalog.dishes.length} dishes, source: ${catalog.source})`,
  );
});
