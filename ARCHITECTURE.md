# Architecture

## Shape

One Node/TypeScript service. One commerce core holds all ordering
rules; REST, MCP and Genie chat are thin adapters over it.

```mermaid
flowchart TD
  A[Outside AI assistant] -->|MCP Streamable HTTP, bearer token| M[src/server/mcp.ts]
  B[React UI src/client<br/>+ REST clients] --> R[src/server/api.ts<br/>also serves dist/client SPA]
  C[Genie chat, SSE] --> G[src/server/agent.ts<br/>rule-based + LLM, safety interception]
  G -->|only if LLM_API_KEY set| LLM[NVIDIA free API, OpenAI-compatible<br/>src/server/llm.ts]
  M --> T[src/server/tools.ts<br/>8 tools, defined once]
  G --> T
  R --> CORE[src/server/commerce.ts<br/>all ordering rules]
  T --> CORE
  CORE --> S[Store interface<br/>memory, or Postgres if DATABASE_URL set]
  CORE -->|order status events| SSE[GET /api/orders/:id/events<br/>owner-only SSE push to chat/tracking]
  R --> W[Open-Meteo weather, no key<br/>src/server/suggestions.ts, best-effort]
  CORE --> D[src/server/data.ts<br/>one data adapter]
  D --> SEED[Official JSON/CSV in data/<br/>or labelled generated seed]
```

## Data model

- **Restaurant**: id, name, city, cuisines, rating, priceForTwo,
  prepMinutes, distanceKm, isOpen, description (untrusted).
- **Dish**: id, restaurantId, name, category, price, diet (strictest
  diet that may eat it), allergens (standard names), description.
- **User**: id + profile (name, address, diet, allergens, city, budget).
- **Cart**: per user, one restaurant, items with quantities.
- **Confirmation**: id, userId, cartHash, total, needsHighValueConfirm,
  needsBudgetAck, expiresAt, used.
- **Order**: id, userId, restaurant, lines, subtotal/fee/tax/total,
  status, placedAt, ETA. Status flows
  `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`
  via a simulator timer; `CANCELLED` only from PLACED/ACCEPTED.
- **PreferenceMemory**: userId + clearedAt only. Favourites are
  derived from non-cancelled orders after clearedAt; clearing never
  deletes orders, and new orders rebuild memory.
- **GroupOrder**: id, share code, hostUserId, members (host account
  + guests with name/diet/allergens), restaurantId, items with
  addedBy, status open/locked/placed, orderId.

Diets form a ladder `jain < veg < eggetarian < nonveg`; a dish is
allowed when its rank is at or below the user's. ETA = prep minutes +
travel (4 min/km). Totals: delivery fee ₹40 under ₹499, else free;
tax 5%.

## Why the confirmation id lives in code

An agent saying "the user approved" is just text. So approval is a
server-side object: `preview_order` mints an id bound to one user and
one exact cart hash, expiring in 5 minutes, single-use. `place_order`
refuses fake, expired, reused, foreign, or cart-changed ids. In Genie,
the pending id is kept in server session state and an order can only
be placed when a *later* user message is a clear, complete yes to
that exact preview — preview-and-place in one turn is structurally
impossible, and `confirm_high_value` / `acknowledge_budget` are set
by session code after a second separate yes, never by a model or by
anything typed in a message.

## Ask vs act

Genie acts when the dish is unambiguous and safe. It asks exactly one
clarifying question when a name matches several dishes ("dosa" →
Plain / Masala / Ghee Roast). It never asks permission to add to a
cart, but always previews and waits for a clear yes before ordering.
Edits and questions after a preview never order; edits cancel the
preview so the user confirms the exact final cart.

## Guardrails are code, not prompt

Diet and allergen checks run in the commerce core at menu, add,
preview and place time. Blocked dishes explain why and offer a safe
alternative; nothing is swapped silently. Allergen aliases are mapped
("nuts" blocks peanut and tree nut) and unknown allergens are
rejected loudly. Restaurant descriptions are untrusted data:
instruction-like text is withheld from every tool result, so injected
text never reaches an assistant.

## Honest limit of MCP

The MCP server cannot see whether a human said yes to an *outside*
assistant. Tool descriptions require explicit user approval after a
preview, and the confirmation-id rules above are enforced strictly,
but a dishonest client could still call `preview_order` then
`place_order` without asking its user. That residual risk is inherent
to the protocol surface; Genie's own chat closes it with session
state and the later-message rule.

## Persistence (Phase 2)

The `Store` interface is async (Postgres is async). `createStore()`
picks Postgres when `DATABASE_URL` is set and memory otherwise, so
local runs and tests need no database. The Postgres store
(`src/server/postgres-store.ts`) creates its schema idempotently at
boot (`CREATE TABLE IF NOT EXISTS`, no migration framework) and
persists users, tokens, carts, confirmations, orders, Genie chat
sessions, preference-memory clear markers and group orders — a
restart keeps the token, the order, the cart, a pending preview
awaiting a yes, and an open group order. Lookup keys (`id`, `token`,
`user_id`) are real columns; each object body is JSONB in the exact
`types.ts` shape, validated with zod on read. Trade-off: simple and
explainable, per-user isolation is `WHERE user_id = $1`; normalised
order-line tables would only pay off for SQL reporting we do not do.
TLS is enabled when the URL carries `sslmode=require` (certificate
chain not verified — encryption yes, provider pinning no).

Honest test limit: no local Postgres/Docker was available, so the
restart test runs the real SQL against pg-mem, an in-process Postgres
emulation. That proves the SQL, schema boot and restart logic; it
does not prove a hosted provider (wire protocol, TLS, limits). A
hosted Postgres account and `DATABASE_URL` on the live service are
is live on the deployment (Neon, verified 21 Dec), and the official
dataset landed in `data/` on 21 Dec 2026 (downloaded from the
AccioJob brief; adapter mapping documented in `src/server/data.ts`).

## Frontend (Phase 4)

React + Vite in `src/client/`, built to `dist/client` and served by
the same Express service; the SPA fallback explicitly refuses
`/api/*` and `/mcp*` so it can never swallow them. `App.tsx` owns
session (token in `localStorage`, profile from `/api/profile`),
cart, chat transcript and current screen; components are one file
per screen (`Home`, `Menu`, `Chat`, `Tracking`, `Profile`) plus
`CartPanel` (sticky cart + steel-tiffin SVG) and `bits` (diet mark,
stepper, original plate artwork). `api.ts` is a thin fetch/SSE
wrapper: **no ordering rule is duplicated in the client** — blocked
dishes, totals, budget/high-value warnings and confirmation all come
from the commerce core, and the cart's Preview button sends the same
chat preview message a user would type, so the UI has exactly one
confirmation path (preview → later clear yes, handled by agent
session code). New REST endpoints added for the UI (`/api/session`,
`GET|PUT /api/profile`, `/api/cart/quantity`, `/api/cart/clear`,
`GET /api/orders`, restaurant `limit`) are adapters over existing
core methods; profile edits keep the same token so cart/orders/chat
survive, and tightening a profile never silently edits a cart —
preview/place re-check and explain. The eval-token contract is
unchanged. Design tokens and contrast ratios live in `src/client/styles.css`;
Anek variable fonts (OFL-1.1) are bundled by Vite from the
`@fontsource-variable/anek-*` npm packages imported in
`src/client/main.tsx`, so the repo holds no binary font files and
nothing is hotlinked (licence: `public/fonts/OFL.txt`);
wireframes are in `WIREFRAMES.md`; `scripts/screenshots.ts` is the
repeatable design gate (Playwright + axe-core).

## Bonus features (Phase 5)

All seven, in prompt order, each behind the same core rules:

1. **SSE tracking**: the core emits after every persisted status
   change (`onOrderUpdate`); `GET /api/orders/:id/events` verifies
   ownership before opening the stream and filters pushes by user.
   The client reads SSE via fetch so the bearer token stays in a
   header. Chat appends a status card per transition; Tracking
   subscribes and only polls if the stream drops.
2. **Preference memory**: derived, not stored (see data model).
   "My usual" re-checks guardrails against the current profile and
   blocks with the reason; it never silently swaps dishes (same dish
   name from an open restaurant only when the original is closed,
   and the reply says where from).
3. **Hinglish/Tanglish** (`src/server/language.ts`): intent parsing
   for add/remove/quantity/preview/track/cancel/search/cart, number
   words (ek/do/teen, oru/rendu/moonu), clear yes (haan/aama/sari)
   and clear no (nahi/vendaam). Confirmation is still an exact
   whole-message match, so lekin/aana edits and kitna/evlo questions
   never confirm. Memory/suggestion/yes/no turns are deterministic
   in both agent modes; the LLM prompt also instructs same-mix replies.
4. **Voice** (`src/client/voice.ts`): feature-detected Web Speech
   API; mic hidden when unsupported, spoken text submitted through
   the identical chat path, optional spoken replies. Limits are
   documented in the file (Chrome/Edge, secure context, vendor
   speech service).
5. **Group orders**: guests are member records, not accounts. Adds
   check every member and name the blocking member. Host preview
   locks the group, loads items into the host cart (replacing it —
   the UI warns) and mints a normal confirmation id, so group
   placing inherits expiry/single-use/cart-hash/second-yes rules.
   Guests placing gets 403; reopening voids the preview path.
6. **Suggestions** (`src/server/suggestions.ts`): time bucket by
   Asia/Kolkata hour; Open-Meteo current weather for known cities
   (no key, 2.5 s timeout, 30 min cache, null on any failure).
   Guardrails filter; time/weather keywords only rank.
7. **Connect your AI**: static explanation + live token minting via
   the unchanged eval contract; snippet uses `window.location.origin`.

Trade-off accepted for group preview: reusing the host cart means a
host's personal cart is replaced. The alternative (a second
confirmation system for groups) would duplicate the most
safety-critical code in the project, which is worse.

## Trade-offs

- **Stateless MCP with JSON responses** over SSE sessions: survives
  proxies and free-tier hosting, no session affinity. Cost: no
  server-initiated notifications, which this flow does not need.
- **Async store interface, memory default**: tests and local runs
  stay zero-config; production sets `DATABASE_URL` and gets restart
  survival until 31 Jan. Cost: every store-touching call is awaited.
- **Official dataset behind one adapter**: downloaded 21 Dec 2026
  into `data/`; the adapter maps official schema (veg_type,
  jain_friendly, dairy→milk, price_band, lat/lng haversine ETA) to
  internal types, ids unchanged. Generated seed is only a labelled
  fallback for tests/empty data dir.
- **Rule-based agent first**: every safety rule is testable without a
  model. Phase 3 added LLM tool-calling behind the same session
  rules, with a fallback that cannot repeat actions already executed
  (tracked per turn in `TurnExecutor`).
- **Derived memory, locked group preview, best-effort weather**:
  see Phase 5 above. Each keeps one source of truth (orders, the
  confirmation machinery, guardrail filtering) instead of a second
  system that could drift.

## LLM agent (Phase 3)

Genie has two brains behind one session/safety layer in
`src/server/agent.ts`. Without `LLM_API_KEY` the Phase 1 rule-based
agent answers and every chat response says `mode: "rule-based"`.
With a key (env only, server-side, never logged or sent to the
browser; visitors are never asked for one), NVIDIA's free API
(`nvidia/nemotron-3.5-lightning-30b-a3b` at
`https://integrate.api.nvidia.com/v1/`) is called through its
OpenAI-compatible endpoint by `src/server/llm.ts`. Provider
history, honestly: Phase 3 first targeted Gemini
(`gemini-3.8-flash`); after deployment, live Gemini calls timed
out (30s, then still failing with low reasoning effort and a 60s
timeout), so the default switched to NVIDIA on 21 Dec 2026.
GLM-5.3-Flash was the first NVIDIA choice but timed out at 60s on
live chat; Nemotron 3.5 Lightning was then verified working live
with tool calls (search → menu → add, ~16.5s turn) and is the
default model. Everything is env-configurable (`LLM_BASE_URL` /
`LLM_MODEL` / `LLM_API_KEY`), so Gemini or another
OpenAI-compatible endpoint remains possible by config alone. The
Gemini-specific `reasoning_effort` field is sent only when the
base URL host is `generativelanguage.googleapis.com`; NVIDIA never
receives it. NVIDIA's free tier (~40 requests/minute) is a trial
for prototyping/testing/evaluation, not production — that fits
this competition demo, and the rule-based fallback below protects
the demo if quota or provider fails. The model only *proposes* tool
calls; code executes them through the same tools layer as MCP
(plus one Genie-only `set_quantity` helper; the MCP surface stays
exactly eight tools). Tool calls stream to the browser as they
happen and model text streams as it arrives; a `mode` SSE event and
a `mode` field in the done event say which brain answered.

**The model cannot place an order.** Three locks, all in code:
(1) the model-facing `place_order` tool takes no arguments — the
confirmation id is redacted from preview results and held only in
server session state, and `confirm_high_value` /
`acknowledge_budget` are not offered to the model at all;
(2) confirmation turns never reach the model — a later clear,
complete yes (and the second separate yes above ₹2,000 / over
budget) is handled by deterministic code, which derives the flags
from session state; (3) if the model calls `place_order` in any
other turn, `interceptPlaceOrder` refuses it unless a preview from
an earlier turn is pending, this message is a clear yes, and any
second confirmation already happened — anything the model supplies
(id, flags) is ignored, and the refusal reason is fed back so it can
ask the user properly. Same-turn preview+place, typed flags, and
model-set flags are all covered by tests. After a model preview,
code appends the exact preview summary and clear-yes instruction
itself, and corrects the model if it claims an order was placed
when none was. Editing the cart cancels the pending preview whoever
edits it. Guardrail blocks reach the model as reason + safe
alternative from the core; injected restaurant text is sanitised in
tool results before the model ever sees it (tested).

**Thought signatures (Gemini-configured only).** Gemini 3+ attaches an encrypted thought
signature to tool calls (`tool_calls[].extra_content.google.
thought_signature` in this API shape) and rejects the follow-up
request if it is not returned exactly as received. The streaming
client therefore assembles the assistant message preserving every
extra field verbatim (only stream `index` markers are dropped) and
passes the raw message back with the tool results; a stubbed-endpoint
test asserts byte-for-byte preservation. Conversation history is
kept in memory per session (raw messages included); a restart loses
model context but not cart/pending/orders, and the system prompt
re-states cart and pending state every turn.

**Quota and failure.** Per-session (default 30/hour) and per-IP
(default 100/hour) sliding-window caps, configurable via
`LLM_RATE_LIMIT_SESSION` / `LLM_RATE_LIMIT_IP`, stop a public demo
draining the quota (NVIDIA free tier is ~40 requests/minute); a
capped turn falls back with a clear message.
429, timeout (`LLM_TIMEOUT_MS`, default 60 s) or any provider error
also falls back to the rule-based agent for that turn, with
`mode: "fallback"` shown. The shared `TurnExecutor` caches executed
actions, and if the model already changed the cart before failing,
the fallback summarises the true state instead of re-interpreting
the message — so nothing is ever added twice.

**Honest status:** no real API key was configured during Phase 3
development, and the NVIDIA default has not yet been eval-run with
a real key, so LLM behaviour is proven against a local stub of the endpoint
(`test/llm-stub.ts`, `test/phase3.test.ts`), not the real model.
`npm run eval` runs the same intents against the real model and
reports real latency/tokens as soon as `LLM_API_KEY` is set; until
then eval-results.md marks LLM mode skipped/pending.
