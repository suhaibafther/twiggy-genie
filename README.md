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
npm run build
npm start            # http://localhost:3000
npm test             # Phase 1 acceptance tests
npm run test:mcp     # real MCP client test (boots its own server)
npm run eval         # 32 intents, writes eval-results.md
npm run typecheck && npm run lint
```

No secrets or API keys are needed for Phase 1. See `.env.example`.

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
| 0. Dataset inspection | Done — no official dataset uploaded yet; generated seed (120 restaurants, 3,000 dishes, labelled) behind one adapter in `src/server/data.ts` |
| 1. Commerce core, contract, safety rules | Done — tests, MCP client test and evals pass (below) |
| 2. Official data + Postgres persistence | Not done — in-memory store behind a `Store` interface; tokens/orders do not survive restart yet |
| 3. Gemini LLM agent | Not done — rule-based agent only; no LLM key used |
| 4. Designed UI (React/Vite) | Not done — placeholder page only |
| 5. Bonus (SSE tracking, memory, Hinglish, voice, group) | Not done |

## Eval results

See [eval-results.md](eval-results.md) for the full table from a real
run: **32/32 intents passed, 0 constraint violations** (independently
scanned), avg 1.56 tool calls/intent, ~1 ms/intent in-process, ₹0 cost
(rule-based mode). Official 40 intents replace these in Phase 2.

One failure found and fixed during Phase 1: the clarifying-question
options were built with a `Map` from name→dish pairs, which keeps the
*last* dish per name — so "add dosa" offered dishes from a closed
restaurant at the end of the catalog. The test caught it; options now
keep the first (best-ranked) dish per name.

## AI usage log

Built with AI assistance (Muse) following a written build prompt,
phase by phase, with tests written for each safety rule. The author
reviews and must be able to explain every file in the walkthrough.
No LLM API key is used by the Phase 1 code at runtime.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md).
