# Contrast + accessibility verification (prompt 8)

Date: 2026-12-22. Screens: home, menu, chat, tracking, group, connect,
profile at 360px and 1440px. Final screenshots in
`docs/design/after-8-verify/` (local, gitignored binaries).

## Method

Programmatic, not eyeballed. A Playwright script boots the built
server, seeds the same session as `scripts/screenshots.ts` (veg,
peanut allergy, Chennai, 3-dish cart), drives the real UI through
home -> menu -> chat checkout preview -> explicit yes -> tracking ->
group -> connect -> profile, and on each screen extracts every
visible text-bearing element's computed foreground colour, effective
background (ancestor backgrounds composited, including glass
`rgba()` layers), font size, weight and opacity. Ratios use the
WCAG 2.x relative-luminance formula. Large text = >=24px, or
>=18.66px at weight >=700 (needs 3:1); everything else needs 4.5:1.
Placeholder pseudo-elements are measured separately. Pairs below are
deduplicated across screens/widths, weakest first. Token pairs that
only appear in states the drive does not reach (hover, notice
banner, focus ring, disabled variants) are computed from the token
hex values in the supplementary tables.

## Fixes made in this prompt

1. **Placeholder text failed AA.** No `::placeholder` rule existed,
   so the browser default grey `#757575` was used: 4.28:1 on cream
   (group dish search) and 4.61:1 on white. Fixed with
   `::placeholder { color: var(--muted); opacity: 1 }` ->
   `#43564f` on white **7.83:1**, on cream **7.27:1**.
2. **Form-control boundaries failed non-text contrast (WCAG
   1.4.11, 3:1).** Input/select borders used `--border #d8e2dc` =
   1.33:1 on white, 1.23:1 on cream. Added `--border-strong
   #6b7f76` (4.27:1 on white, 3.96:1 on cream) for search field,
   filter/order selects, chat composer, profile/group/connect form
   controls. Decorative card borders keep `--border`.
3. **Group code/dish inputs had no border at all** (the v2 layer's
   `.search-row input { border: none }`, meant for the home search
   field wrapper, also hit group inputs). They now get a white
   surface, 1.5px `--border-strong` border and padding.

Colour roles from prompt 5 are unchanged; no token hex changed.

## Text/background pairs measured in the running UI

Weakest enabled pair: **copper `#9a4a08` on cream `#fbf6ec`,
5.81:1** (eyebrow labels, 13px/800) — passes 4.5:1. (Copper on
white is 6.26:1; on steel 5.57:1.) Every enabled pair passes.

| Foreground | Background | Size/weight | Ratio | Needs | Result | Example (screens) |
|---|---|---|---|---|---|---|
| #9a4a08 | #fbf6ec | 13px / 800 | 5.81:1 | 4.5:1 | Pass | home: .eyebrow "Guardrail-checked ordering" (connect, group, home, profile, tracking) |
| #a61c14 | #f6ecec | 15px / 600 | 6.48:1 | 4.5:1 | Pass | menu: .block-note "Blocked for you: Chettinad Chicken is not suitab" (menu) |
| #a61c14 | #f6ecec | 15px / 900 | 6.48:1 | 4.5:1 | Pass | menu: strong "Blocked for you:" (menu) |
| #a61c14 | #eef3f0 | 15px / 700 | 6.69:1 | 4.5:1 | Pass | home: .closed-note "Closed now — cannot take orders." (home) |
| #43564f | #f6ecec | 13px / 400 | 6.76:1 | 4.5:1 | Pass | menu: .muted "No listed allergens" (menu) |
| #43564f | #eef3f0 | 13px / 600 | 6.98:1 | 4.5:1 | Pass | home: .meta-item "28 min" (home) |
| #43564f | #eef3f0 | 13px / 700 | 6.98:1 | 4.5:1 | Pass | chat: .tool-name "preview_order" (chat) |
| #43564f | #fbf6ec | 17px / 400 | 7.27:1 | 4.5:1 | Pass | home: .hero-sub "Genie checks your veg diet and peanut allergy be" (connect, group, home, profile) |
| #43564f | #fbf6ec | 13px / 400 | 7.27:1 | 4.5:1 | Pass | home: .muted "Filtered by your veg diet, peanut allergy and bu" (chat, connect, group, home, menu, profile, tracking) |
| #43564f | #fbf6ec | 15px / 400 | 7.27:1 | 4.5:1 | Pass | tracking: .muted "Order ord_9274262d from Masala Junction 18, deli" (tracking) |
| #43564f | #fbf6ec | 17px / 700 | 7.27:1 | 4.5:1 | Pass | tracking: .eta-label "Order placed — arriving in about" (tracking) |
| #43564f | #fbf6ec | 13px / 700 | 7.27:1 | 4.5:1 | Pass | profile: .muted "Orders above ₹5,000 need your acknowledgement. O" (profile) |
| #a61c14 | #ffffff | 15px / 800 | 7.51:1 | 4.5:1 | Pass | menu: .blocked-tag "Blocked" (menu) |
| #ffffff | #9e174e | 15px / 700 | 7.82:1 | 4.5:1 | Pass | chat: .chip "Yes, place the order" (chat) |
| #ffffff | #9e174e | 15px / 720 | 7.82:1 | 4.5:1 | Pass | connect: .primary-btn "Get test token" (chat, connect, home, menu, profile) |
| #43564f | #ffffff | 15px / 400 | 7.83:1 | 4.5:1 | Pass | home: input "Search restaurants or dishes, e.g. dosa" (chat, connect, group, home, menu, profile, tracking) |
| #43564f | #ffffff | 15px / 400 placeholder | 7.83:1 | 4.5:1 | Pass | home: input::placeholder "Search restaurants or dishes, e.g. dosa" (chat, group, home, profile) |
| #43564f | #ffffff | 13px / 600 | 7.83:1 | 4.5:1 | Pass | home: .muted "Masala Junction 18 · ₹272" (chat, home, menu) |
| #43564f | #ffffff | 13px / 400 | 7.83:1 | 4.5:1 | Pass | menu: .muted "Delivering to Home, Chennai" (chat, connect, group, home, menu, profile) |
| #0e1f1a | #f0b429 | 13px / 800 | 9.16:1 | 4.5:1 | Pass | home: .cart-badge "4" (chat, home, menu) |
| #0e1f1a | #f0b429 | 15px / 700 | 9.16:1 | 4.5:1 | Pass | chat: .chip "Not yet — show my cart" (chat) |
| #ffffff | #073b2c | 13px / 800 | 9.50:1 | 4.5:1 | Pass | chat: .msg-who "You" (chat) |
| #0e1f1a | #ffffff | 13px / 800 | 10.77:1 | 4.5:1 | Pass | chat: .msg-who "Genie" (chat) |
| #073b2c | #eef3f0 | 13px / 700 | 11.20:1 | 4.5:1 | Pass | home: .cuisine-tag "South Indian" (home, menu) |
| #073b2c | #eef3f0 | 13px / 800 | 11.20:1 | 4.5:1 | Pass | chat: .mode-badge "Rule-based mode" (chat) |
| #073b2c | #fbf6ec | 15px / 700 | 11.67:1 | 4.5:1 | Pass | menu: .text-btn "Back to all restaurants" (menu, tracking) |
| #073b2c | #fbf6ec | 13px / 700 | 11.67:1 | 4.5:1 | Pass | tracking: .route-current "(current)" (tracking) |
| #073b2c | #f7faf8 | 13px / 700 | 11.96:1 | 4.5:1 | Pass | chat: summary "Previewed the order total for your approvalprevi" (chat) |
| #073b2c | #fefcfa | 15px / 800 | 12.31:1 | 4.5:1 | Pass | profile: legend "Diet" (profile) |
| #073b2c | #fefefc | 13px / 800 | 12.44:1 | 4.5:1 | Pass | home: .filter-label "Filters" (home) |
| #073b2c | #ffffff | 15px / 600 | 12.57:1 | 4.5:1 | Pass | home: .skip-link "Skip to content" (chat, connect, group, home, menu, profile, tracking) |
| #ffffff | #073b2c | 13px / 650 | 12.57:1 | 4.5:1 | Pass | home: .nav-btn "Restaurants" (connect, group, home, profile, tracking) |
| #ffffff | #073b2c | 15px / 750 | 12.57:1 | 4.5:1 | Pass | home: .ask-genie "Ask Genie" (chat, connect, group, home, menu, profile, tracking) |
| #073b2c | #ffffff | 15px / 720 | 12.57:1 | 4.5:1 | Pass | home: .secondary-btn "Search" (chat, connect, group, home, menu, profile) |
| #ffffff | #073b2c | 13px / 600 | 12.57:1 | 4.5:1 | Pass | home: .price "4.7" (home, menu) |
| #ffffff | #073b2c | 15px / 800 | 12.57:1 | 4.5:1 | Pass | home: span "items · ₹1,504" (chat, connect, group, home, menu, profile, tracking) |
| #ffffff | #073b2c | 15px / 700 | 12.57:1 | 4.5:1 | Pass | menu: .stepper-qty "2" (chat, home, menu) |
| #ffffff | #073b2c | 15px / 400 | 12.57:1 | 4.5:1 | Pass | chat: .msg-para "checkout" (chat) |
| #073b2c | #ffffff | 13px / 700 | 12.57:1 | 4.5:1 | Pass | group: .text-btn "Copy link" (group) |
| #073b2c | #ffffff | 15px / 700 | 12.57:1 | 4.5:1 | Pass | group: .text-btn "Refresh group" (chat, group, home, menu) |
| #073b2c | #ffffff | 15px / 750 | 12.57:1 | 4.5:1 | Pass | connect: code "search_restaurants" (connect) |
| #073b2c | #ffffff | 15px / 800 | 12.57:1 | 4.5:1 | Pass | connect: legend "Diet" (connect) |
| #ffffff | #073b2c | 15px / 650 | 12.57:1 | 4.5:1 | Pass | home: .nav-btn "Restaurants" (connect, group, home, profile, tracking) |
| #0e1f1a | #f6ecec | 17px / 700 | 14.74:1 | 4.5:1 | Pass | menu: .dish-name "Non-veg Chettinad Chicken" (menu) |
| #0e1f1a | #f6ecec | 15px / 600 | 14.74:1 | 4.5:1 | Pass | menu: .price "₹409" (menu) |
| #0e1f1a | #eef3f0 | 17px / 700 | 15.22:1 | 4.5:1 | Pass | home: h3 "Tadka Junction 78" (home) |
| #0e1f1a | #eef3f0 | 13px / 700 | 15.22:1 | 4.5:1 | Pass | menu: span "Non-veg" (menu) |
| #0e1f1a | #f0f4f1 | 13px / 800 | 15.38:1 | 4.5:1 | Pass | home: .diet-chip-city "Chennai" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #f0f4f1 | 13px / 600 | 15.38:1 | 4.5:1 | Pass | home: span "·" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #fbf6ec | 28px / 800 | 15.86:1 | 3:1 | Pass | home: .hero-title "Order food in Chennai, or ask Genie to." (home) |
| #0e1f1a | #fbf6ec | 21px / 720 | 15.86:1 | 3:1 | Pass | home: .section-title "For breakfast" (group, home, menu) |
| #0e1f1a | #fbf6ec | 28px / 750 | 15.86:1 | 3:1 | Pass | tracking: h1 "Track your order" (connect, group, profile, tracking) |
| #0e1f1a | #fbf6ec | 36px / 800 | 15.86:1 | 3:1 | Pass | tracking: .eta-big "53 min" (home, tracking) |
| #0e1f1a | #fbf6ec | 15px / 700 | 15.86:1 | 4.5:1 | Pass | tracking: .route-label "Placed (current)" (profile, tracking) |
| #fbf6ec | #0e1f1a | 13px / 400 | 15.86:1 | 4.5:1 | Pass | connect: .snippet "MCP setup snippet" (connect) |
| #0e1f1a | #fbf6ec | 13px / 700 | 15.86:1 | 4.5:1 | Pass | tracking: .route-label "Placed (current)" (tracking) |
| #0e1f1a | #fefcfa | 15px / 600 | 16.73:1 | 4.5:1 | Pass | profile: .check-label "Jain" (profile) |
| #0e1f1a | #fefdfc | 21px / 800 | 16.85:1 | 3:1 | Pass | home: span "Twiggy Genie" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #fefdfc | 13px / 650 | 16.85:1 | 4.5:1 | Pass | home: .nav-btn "Track" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #fefdfc | 15px / 650 | 16.85:1 | 4.5:1 | Pass | home: .nav-btn "Track" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #fefefc | 13px / 700 | 16.90:1 | 4.5:1 | Pass | home: label "CuisineAny cuisineSouth IndianNorth IndianBiryan" (home) |
| #0e1f1a | #fefefc | 13px / 600 | 16.90:1 | 4.5:1 | Pass | home: .check-label "Veg options" (home) |
| #0e1f1a | #ffffff | 13px / 600 | 17.08:1 | 4.5:1 | Pass | home: select "Any cuisineSouth IndianNorth IndianBiryaniChines" (home) |
| #0e1f1a | #ffffff | 15px / 600 | 17.08:1 | 4.5:1 | Pass | home: .cart-item-name "Mysore Masala Dosa (Combo) Masala Junction 18 · " (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #ffffff | 17px / 700 | 17.08:1 | 4.5:1 | Pass | home: h3 "Masala Junction 18" (home, menu) |
| #0e1f1a | #ffffff | 28px / 750 | 17.08:1 | 3:1 | Pass | menu: h1 "Masala Junction 18" (menu) |
| #0e1f1a | #ffffff | 15px / 700 | 17.08:1 | 4.5:1 | Pass | menu: a "South Indian" (connect, menu) |
| #0e1f1a | #ffffff | 21px / 750 | 17.08:1 | 3:1 | Pass | chat: .icon-title "Genie" (chat) |
| #0e1f1a | #ffffff | 13px / 400 | 17.08:1 | 4.5:1 | Pass | chat: .check-label "Speak replies" (chat) |
| #0e1f1a | #ffffff | 15px / 400 | 17.08:1 | 4.5:1 | Pass | chat: .msg-para "Preview from Masala Junction 18: 2 × Rava Upma, " (chat, group, home, menu, tracking) |
| #0e1f1a | #ffffff | 21px / 720 | 17.08:1 | 3:1 | Pass | tracking: h2 "Order summary" (chat, connect, group, home, menu, profile, tracking) |
| #0e1f1a | #ffffff | 17px / 800 | 17.08:1 | 4.5:1 | Pass | tracking: dt "Total" (chat, group, home, menu, tracking) |
| #0e1f1a | #ffffff | 17px / 600 | 17.08:1 | 4.5:1 | Pass | tracking: .price "₹1,504" (chat, group, home, menu, tracking) |
| #0e1f1a | #ffffff | 15px / 720 | 17.08:1 | 4.5:1 | Pass | tracking: .danger-btn "Cancel this order" (tracking) |
| #0e1f1a | #ffffff | 15px / 500 | 17.08:1 | 4.5:1 | Pass | connect: select "ChennaiBengaluruMumbaiDelhiHyderabadPune" (connect, profile) |

## Supplementary token pairs (states not in the drive)

Computed from token hex: steel `#eef3f0`, cream `#fbf6ec`, surface
`#ffffff`, ink `#0e1f1a`, deep `#073b2c`, leaf `#0b5d43`, beet
`#9e174e`, turmeric `#f0b429`, copper `#9a4a08`, chilli `#a61c14`,
muted `#43564f`, blocked tint `#f6ecec`.

| Pair | Ratio | Where |
|---|---|---|
| White on beet | 7.82:1 | Primary button, chat "Yes" (also measured above) |
| Ink on turmeric | 9.16:1 | Cart badge, chips, notice banner, budget notes |
| Deep on turmeric | 6.74:1 | Turmeric chip text variant |
| White on leaf | 7.89:1 | Tracking done stop icon, veg/safe marks |
| Leaf on white / cream / steel | 7.89 / 7.33 / 7.03:1 | Veg mark, safe/success text |
| Chilli on blocked tint `#f6ecec` | 6.48:1 | Blocked note (icon + text) |
| Chilli on white / steel | 7.51 / 6.69:1 | Blocked tag, closed note (icon + text) |
| Copper on white / cream / steel | 6.26 / 5.81 / 5.57:1 | Eyebrow labels, star rating fill |
| Muted on white / cream / steel | 7.83 / 7.27 / 6.98:1 | Secondary text, placeholders (after fix) |
| Deep on white / cream / steel | 12.57 / 11.67 / 11.20:1 | Links, secondary buttons, tags |
| Ink on white / cream / steel | 17.08 / 15.86 / 15.22:1 | Body text, headings, prices |
| White on deep | 12.57:1 | Ask Genie, nav active, stepper, user bubble |
| Cream on ink | 15.86:1 | Connect MCP snippet |

Hover states keep the same foreground/background pairs (hover only
lifts/shadows or swaps deep->ink text, both stronger), so no hover
pair is weaker than its default.

## Non-text contrast (WCAG 1.4.11, needs 3:1)

| Element | Ratio | Result |
|---|---|---|
| Focus ring leaf `#0b5d43` on white | 7.89:1 | Pass |
| Focus ring leaf on cream (page) | 7.33:1 | Pass |
| Focus ring leaf on steel | 7.03:1 | Pass |
| Input/select border `--border-strong #6b7f76` on white | 4.27:1 | Pass (was 1.33:1) |
| Input/select border on cream | 3.96:1 | Pass (was 1.23:1) |
| Decorative card border `--border #d8e2dc` on white | 1.33:1 | Decorative only; cards are identified by heading/content, not the border |

The 2px focus ring has a 2px offset, so it always sits on the page
surface (cream/white/steel/glass), never directly on a deep or beet
button fill.

## Disabled text (WCAG-exempt, recorded honestly)

Disabled buttons render at `opacity: 0.55` over the cream page.
WCAG 1.4.3 exempts inactive components, and prompt 4 added a
visible reason next to every disabled action, but the measured
ratios are below 4.5:1 and are recorded here rather than hidden:

| Disabled variant | Effective ratio over cream |
|---|---|
| Primary (white on beet) | 3.02:1 |
| Secondary / Add (deep on white) | 3.38:1 |
| Danger (ink on white) | 3.93:1 |
| Text button (deep on cream) | 3.25:1 |
| Chip (ink on turmeric) | 2.79:1 |

## Axe results (axe-core, every main screen, both widths)

Zero violations of any impact — including zero serious/critical —
on all 14 screen/width combinations:

| Screen | Width | Violations |
|---|---|---|
| home | 360px | 0 |
| menu | 360px | 0 |
| chat | 360px | 0 |
| tracking | 360px | 0 |
| group | 360px | 0 |
| connect | 360px | 0 |
| profile | 360px | 0 |
| home | 1440px | 0 |
| menu | 1440px | 0 |
| chat | 1440px | 0 |
| tracking | 1440px | 0 |
| group | 1440px | 0 |
| connect | 1440px | 0 |
| profile | 1440px | 0 |

## Verification

- `npm test` 77/77, `npm run build` pass, typecheck + Biome clean.
- Contrast drive re-run after the fixes: placeholder pair now
  `#43564f` on `#ffffff` 7.83:1; weakest enabled pair 5.81:1;
  only remaining sub-4.5 entry is the WCAG-exempt disabled state.
- Screenshots: `docs/design/after-8-verify/` home/menu/chat/
  tracking/group/connect/profile at 360px and 1440px.
