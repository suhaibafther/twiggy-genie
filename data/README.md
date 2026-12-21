# Official dataset (integrated 21 Dec 2026)

Downloaded from the AccioJob India AI Open Round 2 brief's Dataset
button (`twiggy_genie_v1.zip`) on 21 Dec 2026 and copied here
unchanged: `restaurants.json` / `.csv` (120, R001-R120),
`dishes.json` / `.csv` (3,000, D0001-D3000), `intents.json` (40).
The dataset's own notes are in `DATASET-README.md`. Ids are kept
exactly as issued — hidden tests use them (`get_menu` R001,
`add_to_cart` D0001).

The adapter in `src/server/data.ts` maps the official schema to
internal types: `cuisine` -> `cuisines[]`, `price_band` ->
price-for-two, `lat`/`lng` -> haversine distance to the city centre
(ETA = dish prep + travel), `open_hours`/`is_open`, dish
`veg_type` + `jain_friendly` -> diet ladder, allergen `dairy` ->
`milk`, and `spice_level`/`rating`/`prep_minutes` preserved.
Some restaurant descriptions contain prompt injections; they are
withheld from every tool result by the commerce core.

If these files are absent, the app falls back to a clearly labelled
generated seed (unit tests use that path). `npm run eval` runs the
40 official intents with their `expect` blocks checked.
