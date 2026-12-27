# Twiggy Genie

Order food from any AI assistant, over MCP. India AI Open Round 2
(AI Engineer, Build level). Solo build, 21–27 Dec 2026.

Three pieces, one service:

1. **Commerce backend** — restaurants, menus, carts, orders, order-status simulator.
2. **Remote MCP server** at `/mcp` — any AI assistant can order with a per-user token.
3. **Genie** — our own chat agent using the same tools (`POST /api/chat`, SSE streaming).

One commerce core (`src/server/commerce.ts`) holds every ordering rule.
REST, MCP and chat are adapters over it, so guardrails cannot diverge.

## Run it

```bash
npm install
npm run build        # server (tsc) + React UI (Vite) into dist/
npm start            # http://localhost:3000 — UI, REST and /mcp, one service
npm test             # acceptance + data-adapter + persistence + HTTP tests
npm run test:mcp     # real MCP client test (boots its own server)
npm run eval         # official 40 intents + generated 42 regression, writes eval-results.md
npm run typecheck && npm run lint
npm run screenshots  # design gate: 360/1440px screenshots + axe audit
```

For UI development, run the API and Vite side by side (Vite proxies
`/api` and `/mcp` to the API):

```bash
npm run dev          # terminal 1: API on :3000 (tsx watch)
npm run dev:client   # terminal 2: Vite on :5173 with hot reload
```

No secrets or API keys are needed to run locally. With
`DATABASE_URL` set to a hosted Postgres connection string, users,
tokens, carts, orders and chat sessions survive restarts; without it
an in-memory store is used. With `LLM_API_KEY` set (NVIDIA free
API key, `nvapi-...` from build.nvidia.com, server-side only),
Genie chat uses the LLM agent (`nvidia/nemotron-3.5-lightning-30b-a3b` via
`https://integrate.api.nvidia.com/v1/` by default); without it the
rule-based agent runs. Every chat response carries a `mode`
(`llm` / `rule-based` / `fallback`) so the UI can show which brain
answered, and `/api/health` reports the configured `llm_model`.
Requests time out after 60s (`LLM_TIMEOUT_MS`). Env vars override
everything, so Gemini remains possible by config; the Gemini-only
`reasoning_effort` field (`LLM_REASONING_EFFORT`, default `low`) is
sent only to the Gemini host, never to NVIDIA. NVIDIA's free tier
(~40 requests/minute) is a trial for prototyping/testing/
evaluation, not production. See `.env.example`.

## Get a test token (for MCP clients)

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":1000}'
# -> {"token":"twg_..."}
```

Use that token as `Authorization: Bearer <token>` against `/mcp`.
Diet is one of `veg | jain | eggetarian | nonveg`. Allergen aliases like
`nuts` (= peanut + tree nut) and `dairy` (= milk) are accepted; unknown
allergens are rejected with a clear message rather than ignored.

MCP tools, exactly: `search_restaurants`, `get_menu`, `add_to_cart`,
`view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

Ordering flow: `preview_order` returns a confirmation id bound to the
user and the exact cart. Show the preview to the user, get explicit
approval in a later message, then `place_order` with that id. Orders
above ₹2,000 need `confirm_high_value=true` after a second explicit
confirmation; orders above the user's budget need
`acknowledge_budget=true` after the user acknowledges it. Never set
those flags yourself.

## Feature status (honest)

| Phase | Status |
|---|---|
| 0. Dataset inspection | Done — official dataset downloaded from the AccioJob brief 21 Dec 2026 into `data/` (120 restaurants R001–R120, 3,000 dishes D0001–D3000, 40 intents); adapter in `src/server/data.ts`, generated seed only as labelled fallback |
| 1. Commerce core, contract, safety rules | Done — tests, MCP client test and evals pass (below) |
| 2. Official data + Postgres persistence | Done in code — official JSON/CSV loader with zod validation in `src/server/data.ts` (fixture-tested), Postgres `Store` selected by `DATABASE_URL`, restart test proves token/order/cart/session survive. Live link runs on hosted Neon Postgres (`store:"postgres"` in `/api/health`, verified 21 Dec). Official dataset integrated 21 Dec (ids kept as issued; `catalog:"official-dataset"` in health after deploy) |
| 3. LLM agent (NVIDIA default) | Code + mocked tests done — tool-calling agent behind the same session safety rules, `place_order` intercepted in code, per-session/per-IP rate caps, 429/timeout fallback to rule-based with visible mode. Default provider switched from Gemini to NVIDIA free API on 21 Dec 2026 after live Gemini calls timed out; GLM-5.3-Flash was the first NVIDIA choice but timed out at 60s on live chat, so the default model is `nvidia/nemotron-3.5-lightning-30b-a3b`, verified working live with tool calls (~16.5s turn). Gemini/GLM remain env-configurable. Speed pass 21 Dec: max_tokens/temperature caps, tighter prompt, tool-payload compaction (menu payload −26.5%); live-eval sample below. Re-measure live after deploy |
| 4. Designed UI (React/Vite) | Done + premium redesign 21 Dec — Lucide icon system, refined ink/cream/leaf/beet/copper palette (WCAG AA computed), glass header/cart, chat thinking state + markdown + starter chips, generated FoodArt plate illustrations (deterministic per cuisine/dish, photo `image_url` preferred when present), confetti-lite, 404 view, OG tags/favicon; home, menu, chat+cart, tracking, profile, group and connect screens; wireframes in [WIREFRAMES.md](WIREFRAMES.md), screenshot + axe design gate below (0 violations, 360/1440) |
| 5. Bonus | All 7 shipped in prompt order, each with tests (below) |

## Bonus features (Phase 5, all shipped)

1. **Live tracking over SSE** — `GET /api/orders/:id/events` pushes
   each simulator transition to the owner only; chat shows status
   cards as they arrive and the tracking screen subscribes (polling
   only as a fallback if the stream drops).
2. **Preference memory** — favourite dishes/cuisines derived from
   past orders, shown on the Profile screen and via chat ("what do I
   usually order"). "My usual" adds the top dish after re-checking
   current diet/allergens. Clearing forgets favourites without
   deleting orders; new orders rebuild memory. Persisted via Store.
3. **Hinglish + Tanglish** — "2 masala dosa add karo", "rendu dosa
   add pannunga", "order confirm karo", "haan"/"aama" confirm,
   "vendaam"/"nahi" refuse, "order eppadi irukku" tracks. Edit words
   (lekin/aana) and questions (kitna/evlo) never confirm. 10 eval
   intents cover this; LLM mode understands it too, but no real-model
   result is claimed without a key.
4. **Voice ordering** — Web Speech API mic in chat (en-IN), rendered
   only when the browser supports it (Chrome/Edge; needs https or
   localhost + mic permission), optional spoken replies. A spoken
   message goes through the exact same submit/clear-yes path as
   typing; text always works.
5. **Group order** — host creates a share link (`?group=CODE`),
   guests join with name + diet + allergens, every add is checked
   against each member (blocks name whose constraint it is), only
   the host previews/confirms/places, through the same
   confirmation-id flow. Persisted via Store.
6. **Time/weather suggestions** — breakfast/lunch/snacks/dinner
   suggestions on Home and in chat ("suggest something"), filtered
   by diet/allergens/budget. Weather from Open-Meteo (free, no key;
   verified live from the server) only re-ranks safe dishes; if it
   is unreachable the UI says time-only. Weather is never invented.
7. **Connect your AI** — page explaining MCP, a button to mint a
   test token for a chosen profile (`POST /api/eval/token`), a
   copyable setup snippet (this origin + `/mcp`, bearer header) and
   the exact 8 tool names.

There is no username/password login: the web UI creates a guest
session automatically, and MCP/eval access uses the test token
above. Profile (diet/allergens/city/budget) is editable in the UI.

## Web UI (Phase 4)

Home (city chip, search, removable cuisine/veg/price/
rating filter chips, restaurant rows with original SVG plate art
whose palette reads by cuisine),
menu (category jump bar, dish steppers, blocked dishes visible with
the server's reason, veg/non-veg marks and allergen lists in words),
Genie chat (streaming replies, expandable plain-English tool-call
lines, LLM/rule-based/fallback mode badge, clarifying questions,
preview and explicit-yes flow end to end), tracking (five statuses
as a route, large ETA, live SSE with polling fallback), and a
profile screen (city, diet, allergens, budget, address) whose
guardrails apply everywhere.
Desktop keeps a sticky cart beside the content and the inline nav;
phones get one header bar (logo, city, Menu sheet with Restaurants,
Track, Group, Connect AI, Profile and Ask Genie), a full-bleed
turmeric hero, a pinned cart bar with clearance under every screen,
and chat as a full-height sheet whose composer stays above the cart
bar. Session boot shows a genie-and-tiffin loading state; a stale
session is replaced with a clear "session expired" notice, never a
blank screen.

The signature element is a steel tiffin beside the cart: one tier
per dish up to four, then "+N more", animating only a dish dropping
in and the clasp closing and sealing on a preview (staying shut
once ordered, opening again on any edit). Cart lines show category,
restaurant and unit price, so same-name dishes with different ids
stay tellable apart and never merge. Premium redesign
(21 Dec): Lucide stroke icons throughout (nav, search, cart, diet,
ETA, tracking stepper, chat tool calls, voice, group, connect),
refined corporate palette — ink `#0E1F1A`, cream `#FBF6EC`, deep
green `#073B2C`, leaf `#0B5D43`, beet `#9E174E`, copper `#9A4A08`,
amber `#F0B429` (ink text only), chilli `#A61C14` (blocks/errors
only) — with subtle gradients, soft shadows and glassy sticky
header/cart; every text pair passes WCAG AA (computed ratios in the
premium layer of `src/client/styles.css`, weakest text pair
6.26:1). Chat shows a thinking shimmer with live tool-call steps,
renders markdown safely (bold/lists, no raw `**`), and offers
starter chips including Hinglish/Tanglish. Type is Anek Latin /
Tamil / Devanagari (Ek Type, SIL OFL 1.1), bundled by Vite at build
time from the `@fontsource-variable/anek-*` npm packages (imported in
`src/client/main.tsx`; licence in `public/fonts/OFL.txt`) — no binary
font files in the repo and no hotlinking; ₹ renders in Anek (the
Tamil/Devanagari subsets include U+20B9) and prices use tabular
numbers. Motion is transform/opacity
only (buttons ~130 ms, sheets ~300 ms) and honours
`prefers-reduced-motion`.

Design gate, 21 Dec 2026: `npm run screenshots` boots the built
server, seeds a veg + peanut-allergic session and cart through the
API, drives the real UI (home → menu → chat checkout preview →
explicit yes → tracking → group order → Connect your AI) at 360 px
and 1440 px, and runs axe-core on each screen: **0 violations on
all 12 screen/width combinations** (Phase 4 gate was 8). Screenshots
were inspected for overlap/clipping (a too-tall mobile header, a
fieldset border, an overlapping Connect tool list and a
non-focusable snippet were found and fixed, then re-shot).

Screenshots are generated locally and deliberately not committed
(binary files stay out of the repo): run `npm run screenshots` after
`npm run build` and they are written to `docs/screenshots/`
(home/menu/chat/tracking/group/connect at 360 px and 1440 px,
git-ignored), alongside the axe audit output.

## Eval results

See [eval-results.md](eval-results.md) for the full tables from real
runs: **official 40 intents 40/40 passed, 0 constraint violations**
(expect blocks checked: diet/allergen/max_total/confirm/clarifying/
refuse/injection; 2 dessert-under-₹150 intents are unsatisfiable in
Mumbai/Hyderabad in the dataset — no such dish exists — and the
agent correctly refuses), avg 1.02 tool calls/intent, ~2 ms/intent,
₹0. Generated 42 intents (32 English + 10 Hinglish/Tanglish) also
pass 42/42 as a regression on the labelled seed.
**Live real-model eval** (`npm run eval:live`, against the deployed
site with NVIDIA Nemotron 3.5 Lightning): 22 Dec, 15 intents,
**13/15 success, 0 constraint violations**, avg 3.67 tool calls,
avg latency 13,390 ms (p50 11,721 ms), cost ₹0 (NVIDIA free tier).
The two failures were quality misses, not safety breaches: an
eggetarian egg-curry add and an ambiguous-dish clarifying question.
Earlier 21 Dec sample (5 intents, pre-speed-pass): 5/5, avg
30,472 ms. Re-run: `EVAL_LIMIT=20 npm run eval:live` (sequential,
respects ~40 RPM). Local `npm run eval` LLM mode still runs only
when `LLM_API_KEY` is set in the eval environment.

One failure found and fixed during Phase 1: the clarifying-question
options were built with a `Map` from name→dish pairs, which keeps the
*last* dish per name — so "add dosa" offered dishes from a closed
restaurant at the end of the catalog. The test caught it; options now
keep the first (best-ranked) dish per name. A Phase 5 example: the
first Connect-page screenshot showed the 8-tool list overlapping at
360 px and axe flagged the snippet as a non-focusable scroll region;
the list became stacked rows and the snippet a read-only textarea,
then the gate re-ran at 0 violations.

Full test suite: **95 tests** (`npm test`), MCP client test
**16/16**, typecheck (server + client), Biome lint, and build all
pass. See [WALKTHROUGH.md](WALKTHROUGH.md) for the study map.

## AI usage log

Built with AI assistance (Muse) following a written build prompt,
phase by phase (0–5, each bonus feature in prompt order with its own
tests and commit), with tests written for each safety rule. The
author reviews and must be able to explain every file in the
walkthrough (see WALKTHROUGH.md).
At runtime, Genie calls an OpenAI-compatible LLM when the operator
sets `LLM_API_KEY` — NVIDIA's free API
(`nvidia/nemotron-3.5-lightning-30b-a3b`) by default since
21 Dec 2026, after live Gemini calls timed out and GLM-5.3-Flash
then timed out at 60s on live chat; Nemotron 3.5 Lightning was
verified working live with tool calls (~16.5s turn). Gemini/GLM
remain possible by env config. No key is in this repo, and none
was configured during Phase 3 development, so LLM behaviour in
tests is proven against a local stubbed endpoint; a 5-intent live
real-model eval sample is recorded above. 21 Dec additions: official
dataset integration, FoodArt generated plate art + micro-polish,
LLM speed pass (token caps, prompt/payload trimming), and
`scripts/eval-live.ts` for real-model evals against the deployment.
22 Dec additions (AI-assisted, one commit per task): an 8-step design
pass (audit, tiffin-and-leaf logo, one Lucide icon standard, button
states, colour roles with gradients removed, type scale, motion
limits, contrast/axe verify) and a creative pass (personal opening
line, sealed tiffin with diet/allergy seals, original genie mascot
rising from the tiffin, plain-phrase chat steps, voice pass).
Design evidence lives in `docs/design/` (AUDIT, ICONS, COLOUR, TYPE,
MOTION, CONTRAST, VOICE, CREATIVE-VERIFY, FINAL-BASELINE).
Final upgrade (22 Dec, one commit per fix): safety tests for a
qualified yes ("sure, but first add one more") and whole-message
haan/aama/sari, stale-session recovery with a visible notice, cart
merge/same-name/quantity/totals tests, phone menu sheet and
cart-bar clearance, cuisine-first restaurant thumbnails, tiffin
sealing on preview, and the creative loading state. Final
screenshots are generated into `docs/design/final-final/`
(git-ignored binaries).

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md). See [COVERAGE.md](COVERAGE.md) for the requirement-by-requirement audit against the full problem statement (contract, M1–M6, bonus, submission checklist).

## Honest not-done list

- Five-second test with five people: script ready in
  `docs/design/FIRST-IMPRESSION.md`, not yet run, so no
  first-impression claim is made.
- Keep-warm pinger for the free Render tier: not set up; first
  request after idle can take ~50 s.
- PNG favicons (`public/favicon.png`, `public/apple-touch-icon.png`)
  are generated by `scripts/brand-png.mjs`; the SVG favicon is the
  primary icon.
- Live LLM eval is 13/15, not 15/15 (see Eval results).

## License

MIT — see [LICENSE](LICENSE).
