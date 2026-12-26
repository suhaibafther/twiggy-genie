# Walkthrough notes

How to explain Twiggy Genie in 20 minutes, and the answers to the
questions that matter most.

## What you built, in 3 lines

Twiggy Genie is a food-ordering service any AI assistant can use over MCP, plus Genie, its own chat agent, sharing one commerce core where diet, allergen, budget and confirmation rules live in code.
An order needs a preview and a later clear yes — in English, Hinglish or Tanglish, typed or spoken — and group orders check every member before only the host can place.
It runs on the official dataset with live SSE tracking, preference memory, weather-aware suggestions, a Connect-your-AI page, 95 tests and 40/40 official eval intents with zero guardrail violations.

(566 characters including line breaks, under the 600 limit.)

## Why the confirmation id lives in code

An agent saying "the user approved" is just text — a model can
hallucinate it, a prompt injection can fake it, a user can type
`confirm_high_value=true`. So approval is a server-side object:
`preview_order` mints an id bound to one user and one exact cart
hash, expiring in 5 minutes, single-use. `place_order` refuses fake,
expired, reused, foreign or cart-changed ids. In Genie chat the id
is kept in server session state, redacted from anything the model
sees, and an order is placed only when a *later* user message is a
clear, complete yes to that exact preview. Preview-and-place in one
turn is structurally impossible, and the high-value/budget flags are
set by session code after a second separate yes — never by a model
and never by anything typed in a message. The same machinery guards
group orders: host preview locks the group and mints a normal
confirmation id.

Honest limit: an *outside* MCP assistant's conversation is invisible
to our server, so we cannot see whether its human said yes. Tool
descriptions require approval and the id rules stay strict, but a
dishonest client could preview then place without asking. That is
inherent to the protocol surface; Genie's own chat closes it.

## Ask vs act: how Genie decides

Genie acts when the dish is unambiguous and safe — searching and
adding to a cart never need permission, because a cart is reversible.
It asks exactly one clarifying question when a name matches several
dishes ("dosa" → Plain / Masala / Ghee Roast, answered by number).
It always previews with the full total and waits for a clear yes
before ordering, because ordering spends money. Edits and questions
after a preview never order; edits cancel the preview so the user
confirms the exact final cart. A guardrail block explains why and
offers a safe alternative — never a silent swap. The same shape
holds in Hinglish/Tanglish (haan/aama confirm; lekin/aana edits and
kitna/evlo questions do not) and for voice (spoken text uses the
identical submit path). Money decisions — yes, second yes, memory,
suggestions — are deterministic code in both agent modes; the LLM
only proposes tool calls for everything else.

## One eval failure and its fix

Phase 1: clarifying-question options were built with a `Map` from
name→dish pairs, which keeps the *last* dish per name — so "add
dosa" offered dishes from a closed restaurant at the end of the
catalog. A test caught it; options now keep the first
(best-ranked) dish per name, with a comment explaining why.
Phase 5 design-gate example: the Connect page's tool list overlapped
at 360 px and axe flagged the setup snippet as a non-focusable
scroll region; stacked rows + a read-only textarea fixed both, and
the gate re-ran at 0 violations on 12 screen/width combinations.

## File-by-file study map

Server (`src/server/`):

- `types.ts` — shared types: diet ladder, allergens, cart, order,
  confirmation, chat session, preference memory, group order.
- `data.ts` — the one data adapter: official JSON/CSV loader
  (zod-validated) or the labelled generated seed (120/3,000).
- `commerce.ts` — the core: every ordering rule, guardrails, cart,
  preview/place, simulator + status events, memory, group orders,
  suggestions ranking. Start here.
- `tools.ts` — the exact 8 MCP tools, defined once; `runTool` is the
  single execution path for MCP and Genie.
- `mcp.ts` — Streamable HTTP MCP endpoint, per-user bearer token.
- `agent.ts` — Genie: deterministic safety turns, rule-based brain,
  LLM brain with place_order interception, fallback that cannot
  repeat executed actions (`TurnExecutor`).
- `language.ts` — Hinglish/Tanglish intents, number words,
  clear-yes/no. Pure functions, unit-tested.
- `llm.ts` — OpenAI-compatible streaming client (NVIDIA free API
  by default, Gemini by env), provider-aware `reasoning_effort`
  (Gemini host only), verbatim thought-signature pass-back, rate
  limiter.
- `suggestions.ts` — time buckets (Asia/Kolkata), Open-Meteo weather
  (no key, cached, null on failure).
- `store.ts` / `postgres-store.ts` — async Store interface; memory
  default, Postgres JSONB when `DATABASE_URL` is set, zod on read.
- `api.ts` — HTTP adapter: eval-token contract, REST, chat SSE,
  tracking SSE, group/memory/suggestion routes, SPA serving that
  never swallows `/api` or `/mcp`.
- `index.ts` — boot: load catalog, create store, listen.

Client (`src/client/`): `App.tsx` owns session/cart/chat/screen and
the tracking-SSE subscription; `api.ts` is a thin fetch/SSE wrapper
(no ordering rules client-side); components are one file per screen
(`Home`, `Menu`, `Chat`, `Tracking`, `Profile`, `Group`, `Connect`)
plus `CartPanel` (steel tiffin) and `bits`; `voice.ts` is
feature-detected Web Speech; `styles.css` holds the design tokens
and WCAG-AA contrast notes; `types.ts` mirrors API shapes.

Tests/scripts: `test/phase1.test.ts` (10 safety rules),
`phase3.test.ts` + `llm-stub.ts` (LLM interception vs a stub),
`phase5.test.ts` (one section per bonus), `persistence.test.ts`
(pg-mem restart), `data-adapter.test.ts`, `http.test.ts`;
`scripts/eval.ts` (42 intents, writes eval-results.md),
`scripts/mcp-test.ts` (real MCP client, 16 checks),
`scripts/screenshots.ts` (360/1440 screenshots + axe gate).

## Likely walkthrough questions

- **"What stops the model ordering without asking?"** It never sees
  the confirmation id, its place_order tool takes no arguments, and
  confirmation turns bypass the model entirely. Tests cover
  same-turn preview+place, model-set flags, typed flags.
- **"Allergen trap?"** Guardrails run in the core at menu, add,
  preview and place. Aliases map ("nuts" → peanut + tree nut),
  unknown allergens are rejected loudly, blocks name the reason and
  offer a safe alternative. Group adds check every member.
- **"Prompt injection in restaurant data?"** Descriptions are
  untrusted; instruction-like text is withheld from every tool
  result, tested in MCP and LLM modes.
- **"What if the LLM dies mid-turn?"** Fallback to rule-based with a
  visible mode; the shared TurnExecutor guarantees no executed
  action repeats. 429/timeout/rate-cap all tested against a stub.
- **"Restart?"** With `DATABASE_URL`, users/tokens/carts/orders/
  sessions/memory/groups survive (pg-mem-proven SQL; hosted provider
  still to verify live). Without it, memory store for local runs.
- **"Official dataset?"** Downloaded from the brief 21 Dec, in
  `data/` unchanged, ids as issued (R001/D0001). Adapter maps
  veg_type/jain_friendly/dairy/price_band/lat-lng; ETA is dish
  prep + haversine travel to the city centre. 8 injected
  descriptions are withheld by the sanitizer.
- **"Real LLM numbers?"** Live sample 21 Dec: 5/5 intents,
  0 violations, avg 2.80 tool calls, avg 30,472 ms on the
  pre-speed-pass build (`npm run eval:live`). Speed pass capped
  tokens/temperature and trimmed prompt + tool payloads;
  re-measure after deploy before claiming improvement.
- **"Why NVIDIA, not Gemini?"** Phase 3 first targeted Gemini, but
  live Gemini calls timed out after deployment even with low
  reasoning effort and a 60s timeout. The default switched on
  21 Dec 2026 to NVIDIA's free OpenAI-compatible API
  (`nvidia/nemotron-3.5-lightning-30b-a3b`, ~40 RPM trial tier
  for prototyping/evaluation, which fits a competition demo).
  GLM-5.3-Flash was tried first on NVIDIA but timed out at 60s on
  live chat; Nemotron 3.5 Lightning verified working live with
  tool calls (~16.5s turn). The
  safety architecture is provider-independent — the model only
  proposes tool calls — and Gemini remains one env change away;
  its `reasoning_effort` field is sent only to the Gemini host.
- **"Why does group preview replace the host's cart?"** Reusing the
  one confirmation system beats duplicating safety-critical code;
  the UI warns, and the group locks so the preview cannot drift.
- **"Weather fails?"** Suggestions become time-only and say so.
  Weather only re-ranks dishes that already passed guardrails.
- **"Voice in Firefox/Safari?"** Mic button is hidden; typing is
  the fallback. Spoken yes = typed yes, same server rules.

## Design decisions (22 Dec)

- The steel tiffin is the signature: logo mark, hero tiers that
  mirror the cart, cart header, and the genie mascot rising from it.
  Every decorative element answers what the food is, what the state
  is, or what the brand is.
- Colour roles are strict: beet is the one main action per screen,
  leaf is veg/safe/success, chilli is blocks/errors with icon and
  text, turmeric is background with ink text. No gradients.
- User-facing text never shows internal tool names; chat steps read
  as plain phrases ("Checked your cart total") with the raw tool
  name only in an expandable details row.
- Honest ratings after the creative pass: design 8.5/10, creativity
  8.5/10 (baseline 8/6). The five-second test is still not run, so
  no first-impression claim is made.
- Interviewer answer, eval failure: live LLM eval 13/15 on 22 Dec;
  failures were an eggetarian add and a clarifying question, with
  zero constraint violations — safety lives in code, quality in the
  model.
