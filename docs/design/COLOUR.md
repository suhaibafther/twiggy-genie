# Colour roles — Prompt 5 (22 Dec 2026)

Rules applied: **beet** only for the main action on a screen;
**leaf** only for veg / safe / success; **chilli** only for blocks
and errors, always with icon + text; **turmeric** only as a
background, always with ink text. All UI gradients removed
(`--grad-primary`, `--grad-deep`, `--grad-amber` tokens deleted,
body gradient washes deleted, shimmer sweeps replaced with a flat
opacity pulse). Palette tokens and Anek unchanged.

## Element / old colour / new colour / reason

| Element | Old | New | Reason |
|---|---|---|---|
| `.primary-btn` (Preview, Send, Save, Create…) | `--grad-primary` beet gradient | flat beet, white text | beet = main action; gradient removed |
| Chat "Yes, place the order" (`.chip-yes`) | leaf → deep gradient | flat beet, white text | placing the order is the main action; was competing green vs beet |
| Chat "Not yet" / quick-reply chips (`.chip`) | amber gradient | flat turmeric, ink text | turmeric background + ink; secondary to beet Yes |
| Header "Ask Genie" (`.ask-genie`) | beet gradient | flat deep, white text; active ring cream | global nav CTA must not compete with each screen's beet main action; turmeric ring removed |
| Genie avatar | beet gradient | flat deep | identity mark, not an action |
| Cart badge (`.cart-badge`) | beet gradient, white text | flat turmeric, ink text | count badge is not the main action |
| Cart badge on dark bar | amber gradient, ink | flat turmeric, ink | gradient removed |
| Add button (`.add-btn`) | beet text/border, pink hover | deep text/border, steel hover | many per screen; beet reserved for the one main action |
| Starter-chip hover | beet | deep | suggestion, not main action |
| User chat bubble (`.msg-user`) | beet → deep gradient | flat deep, white text | message, not action |
| Thinking dots | beet / copper / leaf | deep / copper / muted | loading state, not action/success |
| Thinking bar | steel→turmeric shimmer gradient | flat deep, opacity pulse | gradient removed; turmeric is background-with-ink only |
| Skeleton rows / chat skeleton | shimmer gradient sweep | flat steel, opacity pulse (`skeleton-pulse`) | gradient removed; reduced-motion stops the pulse |
| Tracking current stop (dot, ring, label, line) | beet + turmeric ring/pulse | deep + deep-tint ring/pulse | current ≠ main action; turmeric ring removed |
| Tracking done stop | deep gradient dot | flat leaf dot/line, white icon | done = success, so leaf is correct here |
| Tool-list code (Connect) | beet text | deep text | reference text, not action |
| Tiffin "+N more" | beet text | deep text | label, not action |
| Tiffin clasp (CartPanel SVG) | beet fill | deep fill | illustration aligned to roles |
| Mic listening state | beet border/text | deep border/text on steel | active state, not main action |
| Links (`a`), secondary buttons, text buttons | leaf text | deep text (hover ink) | leaf = veg/safe/success only |
| Nav active underline | leaf inset shadow | removed (deep pill bg already marks active) | leaf reserved |
| Checkbox accent | leaf | deep | form control, not veg/safe |
| Diet-chip / search / composer / profile focus borders | leaf | deep (+ deep-tint shadow) | focus border is not veg/safe; the 2 px leaf **focus-visible ring** from Prompt 4 is kept as the one documented exception |
| Mode badge text / tool-call summary | leaf (v1 layer) | deep | status label; the badge's live dot stays leaf = safe/live |
| Mode badge live dot, tracking card border (`.msg-tracking`) | leaf | leaf (kept) | safe/live/success — correct role |
| DietMark veg/eggetarian/jain | leaf square + dot | leaf (kept) | veg — correct role |
| DietMark non-veg | chilli square + triangle | copper square + triangle | chilli reserved for blocks/errors; shape + word still carry meaning |
| Blocked dish note + tag (`.block-note`, `.blocked-tag`) | chilli, icon + text | chilli, icon + text (kept); row bg flat `#f6ecec` | block — correct role; gradient removed |
| Closed note (`.closed-note`, Home + Menu) | chilli text, **no icon** | chilli + Ban icon + text | chilli must always be icon + text |
| Connect error (`.block-note`) | chilli text, **no icon** | chilli + ShieldAlert icon + text | same |
| Danger buttons (cancel order, forget favourites) | chilli text/border | ink text/border, steel hover | destructive action is not a block/error message; label + icon carry it |
| Notice banner (`.notice`, App + Group alerts) | pale gradient, turmeric border, no icon | flat turmeric bg, ink text, TriangleAlert icon + text | turmeric background + ink; alert gets icon + text |
| Budget notes (`.budget-note`) | pale amber gradient | flat turmeric bg, ink text | turmeric background + ink |
| Body background | radial + linear gradient washes | flat cream | gradients removed |
| Notice/menu-head/cart-panel/chat-sheet/chat-welcome/closed-row surfaces | assorted pale gradients | flat surface / cream / steel | gradients removed |
| Stepper, rating pill, mobile cart bar, tool icon | deep gradient / deep | flat deep, white text | gradient removed; deep is the neutral brand colour |
| Confetti colours | turmeric/beet/leaf/orange/blue | turmeric/deep/copper/orange/blue | celebration decoration aligned to roles (beet/leaf removed) |
| FoodArt plate art | 12 cuisine palettes, internal SVG art | **unchanged** | illustration, not UI colour; documented exception |

## Contrast (recomputed, WCAG)

Changed pairs, all AA for normal text (≥ 4.5:1):

- white on beet 7.82:1 · ink on turmeric 9.16:1 · deep on turmeric
  (notice Dismiss) 6.74:1 · deep on white 12.57:1 · deep on cream
  11.67:1 · deep on steel 11.20:1 · white on deep 12.57:1 ·
  chilli on white 7.51:1 · chilli on blocked tint `#f6ecec`
  6.48:1 · ink on cream 15.86:1 · muted on cream 7.27:1 ·
  white on leaf 7.89:1.
- Weakest text pair overall is unchanged: **copper on white
  6.26:1** (eyebrow labels). Every text pair passes AA.

Verification: `npm test`, `npm run build`, screenshots + axe in
`docs/design/after-5-colour/` (gitignored binaries).
