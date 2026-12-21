# Architecture

## Shape

One Node/TypeScript service. One commerce core holds all ordering
rules; REST, MCP and Genie chat are thin adapters over it.

```mermaid
flowchart TD
  A[Outside AI assistant] -->|MCP Streamable HTTP, bearer token| M[src/server/mcp.ts]
  B[Web / REST clients] --> R[src/server/api.ts]
  C[Genie chat, SSE] --> G[src/server/agent.ts]
  M --> T[src/server/tools.ts<br/>8 tools, defined once]
  G --> T
  R --> CORE[src/server/commerce.ts<br/>all ordering rules]
  T --> CORE
  CORE --> S[Store interface<br/>memory now, Postgres Phase 2]
  CORE --> D[src/server/data.ts<br/>one data adapter]
  D --> SEED[Generated seed<br/>official data swaps in here]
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

## Trade-offs

- **Stateless MCP with JSON responses** over SSE sessions: survives
  proxies and free-tier hosting, no session affinity. Cost: no
  server-initiated notifications, which this flow does not need.
- **In-memory store behind an interface** for Phase 1: fast to build
  and test; Phase 2 swaps in hosted Postgres so tokens and orders
  survive restarts until 31 Jan.
- **Generated seed behind one adapter**: the official dataset was not
  available in Phase 0. The adapter is the only file that changes
  when `data/` arrives; the core never sees raw dataset rows.
- **Rule-based agent first**: every safety rule is testable without a
  model. Phase 3 adds Gemini tool-calling behind the same session
  rules, with a fallback that cannot repeat actions already executed
  (tracked per turn in `TurnExecutor`).
