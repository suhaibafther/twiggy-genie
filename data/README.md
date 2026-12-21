# Official dataset goes here

Phase 0 and Phase 2 checks (21 Dec 2026): this folder had no official
dataset, only this README. Until the official files are added here,
the app uses a clearly labelled generated seed (120 restaurants,
3,000 dishes) from `src/server/data.ts`, and evals run 42 generated
intents (32 English + 10 Hinglish/Tanglish). Nothing here is invented official data.

The load path is real and tested with fixtures in `test/fixtures/`
(labelled test data, not official). Drop in either pair and it is
loaded and validated with zod at boot, failing loudly on bad rows:

- `restaurants.json` + `dishes.json` (JSON arrays of row objects), or
- `restaurants.csv` + `dishes.csv` (header row; list fields use `|`)

Row fields (camelCase or snake_case): restaurant `id, name, city,
cuisines, rating, priceForTwo, prepMinutes, distanceKm, isOpen,
description`; dish `id, restaurantId, name, category, price, diet`
(`jain|veg|eggetarian|nonveg`), `allergens` (standard names),
`description`.

Official eval intents: `intents.json` (or `sample_intents.json` /
`intents.csv`) with rows like
`{name, diet, allergens, city, budget, messages: [...]}` plus optional
`expect_contains` / `expect_order`. `npm run eval` runs them when
present and states which intents ran in `eval-results.md`.

Only the adapter in `src/server/data.ts` knows the raw dataset shape;
the commerce core consumes the internal types in
`src/server/types.ts`, never raw dataset rows.
