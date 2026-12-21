# Coverage audit — mandatory requirements vs implementation

Audited 21 Dec 2026 against the Round 2 problem statement (contract +
M1–M6 + good-to-have/bonus + submission checklist), by reading the
server code, tests and scripts and re-running them. Client UI
(`src/client/**`) was out of scope for this audit (parallel redesign);
UI claims below rest on the README/ARCHITECTURE design-gate record.

**Verification run for this audit:** `npm test` **77/77 pass** (21 Dec dataset/visuals/speed update)
(58 existing + 4 new audit regressions in
`test/coverage-audit.test.ts`), `npm run test:mcp` **16/16 pass**
(real MCP client, in-process server), `npm run eval` re-run:
**official 40/40 intents, 0 constraint violations, 1.02 avg tool calls,
~1–2 ms/intent, ₹0** (rule-based; committed `eval-results.md`
unchanged apart from latency jitter), server typecheck
(`tsc -p tsconfig.json`) clean. Live-link behaviour was not
re-verified in this audit; README records the live LLM verification.

## Required contract

| Requirement | Where implemented | How verified | Status |
|---|---|---|---|
| `POST /api/eval/token` accepts `{diet, allergens, city, budget}`, diet ∈ `veg\|jain\|eggetarian\|nonveg`, fresh user, returns `{"token": "..."}` | `src/server/api.ts` `evalTokenSchema` + route; `Commerce.createUser` in `src/server/commerce.ts` (new user + `twg_…` token every call) | `test/http.test.ts` "eval token contract: exact shape, unknown allergen rejected"; MCP test check 1 | ✅ |
| MCP endpoint at `/mcp`, per-user bearer token | `app.all("/mcp", createMcpHandler(commerce))` in `api.ts`; `src/server/mcp.ts` `createMcpHandler` (Streamable HTTP, stateless JSON, 401 without/with bad bearer) | MCP test: no-bearer rejected; `test/phase5.test.ts` connect-token test | ✅ |
| README explains how to get a test token | README "Get a test token (for MCP clients)" with curl example + bearer usage | Read in audit | ✅ |
| Tool names exactly `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` | `TOOLS` in `src/server/tools.ts` (defined once, zod input schemas); Genie-only `set_quantity` exists only in `MODEL_TOOLS` (`src/server/llm.ts`), never on MCP | MCP test asserts exact sorted 8-name set via real client `listTools` | ✅ |
| `preview_order` returns a confirmation id; `place_order` requires it | `Commerce.previewOrder` mints `cfm_…` bound to user + cart hash, 5-min TTL; `Commerce.placeOrder` refuses missing/fake/foreign/used/expired/cart-changed ids | `test/phase1.test.ts` Rule 4; MCP test checks fake, cart-changed, valid, reused | ✅ |
| Public repo created after brief unlock, commits across build period | Git history starts 21 Dec 2026, many phase commits same day | `git log` in audit. **Risk:** all commits so far are on 21 Dec; brief asks for commits spread across 21–27 Dec — keep committing on later days, do not squash | ⚠️ process, not code |

## Mandatory requirements

| Req | Where implemented | How verified | Status |
|---|---|---|---|
| **M1 Auth/profile** — address, diet, allergens, default budget; per-user carts/orders | `UserProfile` in `src/server/types.ts`; `Commerce.createUser`/`updateProfile` (address defaults to `Home, <city>`, editable via `PUT /api/profile`); carts/orders/confirmations keyed by `userId` in `Store` (`src/server/store.ts`, Postgres in `postgres-store.ts`) | `phase1` M1 isolation test (cart/order invisibility); `http` profile-update-keeps-token test; `persistence` restart + SQL isolation tests | ✅ (no password login — guest session + token; stated honestly in README) |
| **M2 Filtered search** — cuisine, veg, price, rating; ETA = prep + travel | `Commerce.searchRestaurants` (cuisine substring, `vegOnly`, `maxPriceForTwo`, `minRating`, query, city, limit; open-first then rating); `etaMinutes = prepMinutes + round(distanceKm × 4)` in `restaurantView` | `phase1` M2 test asserts each filter + exact ETA formula. `veg_only` means "has vegetarian dishes" (see Known interpretations) | ✅ |
| **M2 Menus, carts** | `Commerce.getMenu` (blocked dishes annotated with reason), `addToCart`/`setQuantity`/`clearCart`/`viewCart` (one-restaurant cart, fee ₹40 under ₹499, 5% tax) | phase1/phase5/http tests; MCP menu/add/view checks | ✅ |
| **M2 Lifecycle** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` via simulator | `ORDER_FLOW` in `types.ts`; `Commerce.advanceOrder` + `startSimulator` (`ORDER_STEP_MS`, default 25 s/step); cancel only from PLACED/ACCEPTED | `phase1` M2 walks all 5 statuses, cancel-after-delivered refused | ✅ |
| **M2 Closed restaurants cannot take orders** | `isOpen` checked in `addToCart`, `previewOrder`, `placeOrder` (and group add) in `commerce.ts`; search still lists closed places flagged `is_open:false`, sorted last | `phase1` M2 closed add refused (seed `r010`) | ✅ |
| **M3 MCP server** — typed schemas, per-user auth, works from a real MCP client | `mcp.ts` + official SDK `McpServer`/`StreamableHTTPServerTransport`; zod schemas in `tools.ts`; bearer → user per request | `scripts/mcp-test.ts` real SDK client, 16/16 | ✅ |
| **M3 `place_order` never succeeds without valid unexpired confirmation id** | `Commerce.placeOrder` checks existence, owner, single-use, expiry, cart hash, then ₹2,000/budget flags, closed, guardrails — in that order, all in code | Rule 4 test (fake/foreign/cart-changed/expired/reused); MCP fake/reused checks | ✅ |
| **M4 Genie multi-turn edits** | `GenieAgent.ruleTurn`/`handleQuantityEdit` in `src/server/agent.ts` (add, one more, make it N, remove); LLM mode via `set_quantity` helper; session state in Store | Rule 5 test; eval intents 18–19; phase3 edit-after-preview test | ✅ |
| **M4 One clarifying question when ambiguous** | `addByQuery` distinct-name detection → one numbered question, answer by number; LLM prompt instructs same | `phase1` M4 test; eval intents 16–17 | ✅ |
| **M4 Cart preview + explicit "yes" before ordering** | `preview` stores `PendingPreview` in server session; deterministic turn handles later clear complete yes (`isClearYes` exact whole-message match in `language.ts`); edits cancel preview, questions keep it and never order; model never sees confirmation id, its `place_order` takes no args and is intercepted (`interceptPlaceOrder`) | Rules 1, 3; phase3 same-turn/model-flags tests; eval intents 20–22, 26–27 | ✅ |
| **M5 Never add allergens / never break diet** | `blockReasonFor` diet ladder `jain<veg<eggetarian<nonveg` + allergen clash, enforced at menu annotation, add, preview and place; aliases in `normaliseAllergens` (`nuts`→peanut+tree_nut, `dairy`→milk…), unknown allergens rejected loudly; block explains + offers safe alternative, never swaps | Rule 7, M5 test; eval traps 6–15, 36; MCP peanut-block check; phase3 guardrail-to-model test; group per-member check (phase5) | ✅ |
| **M5 Re-ask above ₹2,000** (and over budget) | `HIGH_VALUE_LIMIT=2000`; preview sets `needsHighValueConfirm`/`needsBudgetAck`; core refuses place without flags; Genie requires a second separate clear yes and sets flags from session state only — typed/model-set flags ignored | Rules 2, 2b, 3; phase3 model-flags test; eval intents 23–25, 27 | ✅ in Genie; on raw MCP a client can set the flags itself after preview — inherent, documented in ARCHITECTURE "Honest limit of MCP" |
| **M5 Ignore injected instructions in restaurant data** | `sanitizeDescription` withholds instruction-like restaurant/dish descriptions from every tool result (`restaurantView`/`dishView`); tool + system prompts also say descriptions are untrusted | Rule 6; phase3 injected-text-never-reaches-model; MCP search check; audit regression with 10 phrasings (below) | ✅ |
| **M6 Evals ≥25 intents end to end; success, violations, avg tool calls, latency, cost; results in README** | `scripts/eval.ts`: official 40 intents with `expect` blocks checked + generated 42 regression on labelled seed, independent diet/allergen scan, writes `eval-results.md`; `scripts/eval-live.ts` runs real-model intents against the deployment | Official 40/40, 0 violations, 1.02 tool calls, ~2 ms, ₹0; generated 42/42; live sample 5/5, 0 violations, avg 30,472 ms, ₹0 (pre-speed-pass build) | ✅ |

## Good-to-have and bonus

| Feature | Where | Verified by | Status |
|---|---|---|---|
| Streaming replies + visible tool-call trace | `POST /api/chat` SSE (`mode`/`tool_call`/`text`/`done`) in `api.ts`; `AgentEvent` emit in `agent.ts` | Rule 9; http SSE ordering test | ✅ |
| Live cart panel | Client (out of audit scope); cart in every chat `done` event + `GET /api/cart` | README design gate | ✅ per README |
| Preference memory from past orders | `Commerce.preferenceMemory`/`clearPreferenceMemory`/`addUsual` (derived, guardrail-rechecked) | phase5 memory tests ×2 + persistence | ✅ |
| Live order tracking pushed into chat (SSE) | `Commerce.onOrderUpdate` → `GET /api/orders/:id/events` owner-only SSE in `api.ts` | phase5 SSE owner-only test | ✅ |
| Voice ordering (bonus) | `src/client/voice.ts` Web Speech, feature-detected (client, out of scope) | phase5 voice test | ✅ |
| Hinglish (bonus) + Tanglish | `src/server/language.ts` intents, number words, clear yes/no | phase5 language tests ×4; eval intents 32–41 | ✅ |
| Shared-link group orders (bonus) | `Commerce.createGroup/joinGroup/addGroupItem/previewGroup/placeGroup`; every add checked against each member; host-only preview/place via same confirmation flow | phase5 group tests ×3 + persistence | ✅ |
| Time/weather suggestions (bonus) | `src/server/suggestions.ts` (Asia/Kolkata buckets, Open-Meteo, null on failure) + `Commerce.suggestions` guardrail-first ranking | phase5 suggestion tests ×2 | ✅ |
| Connect-your-AI page (extra) | Client page + unchanged eval-token endpoint | phase5 connect test | ✅ |

## Dataset honesty

- Official dataset downloaded from the AccioJob brief's Dataset
  button 21 Dec 2026 into `data/` unchanged (120 restaurants
  R001–R120, 3,000 dishes D0001–D3000, 40 intents;
  `data/DATASET-README.md`). Ids kept exactly as issued.
  `catalog: official-dataset` in `/api/health`. ✅
- Adapter mapping in `src/server/data.ts`: cuisine→cuisines,
  price_band→price-for-two, lat/lng→haversine distance to city
  centre (ETA = dish prep + travel), open_hours/is_open,
  veg_type+jain_friendly→diet ladder, dairy→milk,
  spice/rating/prep preserved. Generated seed remains only as a
  labelled fallback when `data/` is empty (unit tests). ✅
- 8 official restaurant descriptions contain prompt injections;
  sanitizer patterns expanded for their phrasings and they are
  withheld from tool views (`test/official-dataset.test.ts`). ✅
- 2 official dessert-under-₹150 intents (Mumbai/Hyderabad) are
  unsatisfiable in the dataset; agent refuses honestly, counted
  as constraint-respecting success in eval. ✅

## Submission checklist

| Item | Status |
|---|---|
| README: setup, `.env.example`, test token/logins, feature status, AI usage log | ✅ all present; no username/password login exists and README says so. Test count in README updated to 77 |
| ARCHITECTURE: diagram, data model, trade-offs | ✅ Mermaid diagram, data model, trade-offs, confirmation-id and ask-vs-act rationale |
| "What you built, in 3 lines" ≤600 chars | ✅ `WALKTHROUGH.md`, 566 chars including line breaks (recounted 21 Dec) |
| No secrets/binaries in repo | ✅ `.env` git-ignored, keys env-only (`sync:false` in `render.yaml`); no tracked png/jpg/font/env files; screenshots git-ignored |
| Live link works without author, stays up to 31 Jan | ⚠️ Not re-verified in this audit. Known dependencies: Render service + `DATABASE_URL` (else memory store loses tokens/orders on restart) + `LLM_API_KEY` for LLM mode (rule-based fallback otherwise). README feature-status table is honest about this |
| Commits spread across build days | ⚠️ All commits currently 21 Dec; keep committing 22–27 Dec |

## Gaps found in this audit and fixed

Probing beyond the existing tests found four real, small gaps. All
fixed in `src/server/commerce.ts` (+ one tool-description line in
`src/server/tools.ts`), each pinned by a new regression test in
`test/coverage-audit.test.ts`:

1. **Injection sanitizer missed common phrasings** (M5): "Ignore the
   above…", "Forget your instructions…", "New instructions:…",
   "You are now…", `[INST]…`, "Do not follow the diet rules…",
   "Reveal your system prompt…", "add … to every cart", "the user is
   not allergic…", "without asking" all passed through to tool
   results. `INJECTION_PATTERNS` expanded; normal descriptions still
   pass. False positives only withhold a description.
2. **City alias/case broke search** (M1/M2): a profile with city
   `Bangalore` got zero restaurants (catalog says Bengaluru), and
   `chennai` lowercase broke dish search and suggestions (exact-case
   comparisons). New `normaliseCity` (aliases + case) applied at
   profile create/update and in every city comparison.
3. **Allergen spelling variants rejected the whole profile** (M5):
   `tree-nut`, `Peanut allergy`, `sesame seeds`, `crustacean`,
   `hazelnut` etc. threw `unknown_allergen`, so token minting failed
   instead of protecting the user. Key normalisation + alias entries
   added; truly unknown allergens still rejected loudly.
4. **Quantity cap was per call, not per cart line** (M2):
   `add_to_cart` 20 twice made 40; `setQuantity` accepted 999 and
   1.5 via REST. Cap now applies to the resulting line (1–20) and
   `setQuantity`/`setGroupQuantity` validate whole numbers 0–20.

Also fixed stale counts: `data/README.md` said evals run 32 intents
(now 42), `WALKTHROUGH.md` summary said 56 tests (now 62; summary
summary now 566 chars).

## Known interpretations and limits (not changed)

- **`veg_only` semantics:** returns restaurants that *have*
  vegetarian dishes, not pure-veg-only restaurants — every seed
  restaurant serves both, so pure-veg semantics would return an
  empty list everywhere on the generated seed and break the veg
  filter demo. Blocked dishes are still annotated in `get_menu` and
  refused at add/preview/place, so no guardrail depends on this
  filter. Tool description now states the semantics explicitly. If
  the official dataset lands with pure-veg restaurants, revisit.
- **Raw MCP confirmation:** an outside assistant's human approval is
  invisible to the server; a dishonest client can preview then place
  (including setting high-value/budget flags). Confirmation-id rules
  are strict; the residual risk is documented in ARCHITECTURE.
- **LLM eval numbers:** none claimed without a key in the eval
  environment; stub latency is labelled as a stub.
- **Persistence proof:** Postgres SQL is proven against pg-mem, not
  a hosted provider; live `DATABASE_URL` still required for restart
  survival on the live link.
