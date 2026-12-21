# Twiggy Genie — Phase 4 wireframes

Text wireframes for the four screens, drawn before UI code (Phase 4
design gate). Suhaib authorised proceeding past wireframe review on
21 Dec 2026, so these are the record of the intended layout, not a
blocking approval step.

Shared rules for every screen:

- 360 px mobile first; content column widens, it does not re-invent
  itself, at desktop widths. Spacing on a 4 px grid.
- Header on every screen: wordmark, city + diet chip, Profile, and a
  **Ask Genie** button — chat is reachable from everywhere.
- The cart is never hidden: sticky rail beside content on desktop,
  pinned cart bar on phones. Full total (subtotal + delivery fee +
  tax) is shown before any confirmation.
- Steel tiffin beside the cart: one tier per dish (max 4, then
  "+N more"). Only two animations: a dish tier dropping in, and the
  clasp closing when an order is confirmed.
- Blocked dishes stay visible with the reason in words, never colour
  alone. Empty, loading, error and closed states are designed, not
  blank.
- Tokens: steel `#F4F7F6` background, surface `#FFFFFF`, ink
  `#152321`, leaf `#0F6B4F` (safe/veg/success), beet `#B01E5A` (main
  actions), turmeric `#F2B705` (highlight, ink text only), chilli
  `#B3261E` (blocks/errors only). Type 13/15/17/21/28/36, body
  15/1.5, prices 600 with tabular numbers. Radius 6/12/20.

## 1. Home

```
+--------------------------------------------------------------+
| Twiggy Genie        Chennai · Veg    [Profile] [Ask Genie]   |
+--------------------------------------------------------------+
| Order food, or ask Genie to.                                 |
| [ Search restaurants or dishes            ]                  |
| Filters: [South Indian x] [Veg only x] [<= Rs800 x] [4.0+ x]|
|          (chips are removable; Add filter row below)         |
|                                                              |
| +-------------------+  +-------------------+   +-----------+ |
| | [SVG plate art]   |  | [SVG plate art]   |   | Your cart | |
| | Annapurna Kitchen |  | Lotus Bhavan      |   | [tiffin]  | |
| | South Indian      |  | North Indian      |   | items...  | |
| | * 4.6  25 min     |  | * 4.4  31 min     |   | Total Rs. | |
| | Rs600 for two     |  | Rs800 for two     |   | [Preview] | |
| +-------------------+  +-------------------+   +-----------+ |
| | Closed row: name, "Closed now", no order action, muted   | |
| +----------------------------------------------------------+ |
+--------------------------------------------------------------+
Phone: one column of rows; cart becomes a pinned bottom bar
("2 items · Rs 345 · View cart") above the safe-area inset.
```

Layout notes: location + diet chip sit at the very top (tapping
opens Profile). Search is one field; cuisine/veg/price/rating are
removable chips with an × and a word, plus controls to add them.
Restaurant rows (not identical cards everywhere — rows with an
original SVG plate motif tinted per cuisine) show name, cuisines,
rating with a star glyph, ETA in minutes, price for two, distance.
Closed restaurants stay listed, labelled "Closed now", and cannot
be ordered from. Loading = skeleton rows; error = message + retry;
empty = "No restaurants match" + clear-filters action.

## 2. Menu

```
+--------------------------------------------------------------+
| [<- Restaurants]   Chennai · Veg        [Profile] [Ask Genie]|
+--------------------------------------------------------------+
| Annapurna Kitchen 1                                          |
| South Indian · * 4.6 · 25 min · Rs600 for two · 2.1 km       |
| Delivering to Home, Chennai                                  |
| [South Indian] [Biryani] [Desserts]   <- category jump bar   |
|                                                              |
| South Indian                                    +-----------+|
| [veg mark] Masala Dosa            Rs 120  [ - 1 + ]  cart    ||
|   Contains: milk                                             ||
| [veg mark] Peanut Sundal          Rs 90   [Blocked]          ||
|   Blocked: contains peanut, which you are allergic to.       ||
| [non-veg]  Chicken Biryani        Rs 320  [Blocked]          ||
|   Blocked: not suitable for a veg diet.                      ||
|                                                              |
| (sticky cart rail / pinned cart bar, as Home)                |
+--------------------------------------------------------------+
```

Layout notes: restaurant header first, then a sticky category jump
bar (anchor links, keyboard reachable). Dish rows: veg/non-veg mark
(shape + word), name, price, allergen list in words, Add button
that becomes a − qty + stepper. Blocked dishes remain visible with
the exact server reason and no Add control; the safe alternative is
offered by Genie/chat and by the API error, never swapped silently.
Closed restaurant: header says "Closed now", Add controls disabled
with the reason. Empty category, loading and error states included.

## 3. Chat with cart

Desktop:

```
+--------------------------------------------------------------+
| Twiggy Genie        Chennai · Veg    [Profile] [Restaurants] |
+-------------------------------------------+------------------+
| Genie                       [Rule-based]  | Your cart        |
| Replies stream in; tool calls appear as   | [steel tiffin]   |
| readable lines that expand to details:    | Masala Dosa x2   |
|   > Searched restaurants (Chennai)        | [ - 2 + ] Rs 240 |
|   > Added Masala Dosa to your cart        | Subtotal  Rs 240 |
|                                           | Delivery  Rs 40  |
| Genie: Which dosa did you mean?           | Tax (5%)  Rs 12  |
|   1. Plain Dosa  2. Masala Dosa ...       | Total     Rs 292 |
| You: 2                                    | [Preview order]  |
| Genie: Added... Preview: total Rs 292.    |                  |
|   Reply yes to place this order.          |                  |
| [ Type a message...            ] [Send]   |                  |
+-------------------------------------------+------------------+
```

Phone: chat is a full-height sheet; the cart bar is pinned below
the composer ("2 items · Rs 292 · View cart") and expands to the
same cart panel. Mode indicator (LLM / Rule-based / Fallback) is
always visible in the chat header. Clarifying question, preview
with full total, and explicit-yes flow all work by typing; a
"Preview order" button in the cart sends the same preview request
through chat so there is exactly one confirmation path in the UI.
Tool-call lines are `<details>`-style expandable rows with a plain
English label first, raw arguments inside.

## 4. Tracking

```
+--------------------------------------------------------------+
| Twiggy Genie        Chennai · Veg    [Profile] [Ask Genie]   |
+--------------------------------------------------------------+
| Order ord_xxxx from Annapurna Kitchen 1                      |
|                                                              |
|        Arriving in about                                     |
|        25 min              <- ETA, large type (36 px)        |
|                                                              |
|  o----o----o----o----o     <- route of five statuses         |
|  Placed Accepted Preparing Out for   Delivered               |
|                              delivery                        |
|  (current stop filled + labelled "current"; done stops       |
|   ticked; upcoming stops hollow; words, not colour alone)    |
|                                                              |
| Items, address, and full total recap.                        |
| [Cancel order] (only while Placed/Accepted)                  |
| Status refreshes automatically every few seconds.            |
+--------------------------------------------------------------+
Phone: route turns vertical so labels never clip at 360 px.
```

Layout notes: ETA is the largest type on the screen. The five
statuses form one route; current stop is marked with a filled
marker, a ring and the word "current" (screen-reader text too).
Cancelled orders show a plain cancelled state instead of the
route. Polling stops at Delivered/Cancelled. (Live SSE push into
chat is Phase 5; Phase 4 polls.)

## Profile (supporting screen)

City, diet, allergens (checkboxes with standard names), budget and
delivery address, saved through the API to the same server session.
Guardrails visibly applied: the diet chip in the header, blocked
dishes on menus, budget warning in the cart/preview when the total
passes the budget. Saving a stricter profile never silently edits
an existing cart — preview/place re-check in the core and explain.
