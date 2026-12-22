# Design audit — Prompt 1 (22 Dec 2026, no code changes)

Screenshots regenerated fresh today against the current build
(`npm run build && npm run screenshots`, axe 0 violations on all 12
screen/width combos) and copied to `docs/design/before/` (gitignored,
binary): home, menu, chat (with cart), tracking, group at 360 px and
1440 px. Tests 77/77 pass, build passes.

## Screens and components (`src/client/components/`)

| File | Lines | What it is |
|---|---|---|
| `Home.tsx` | 319 | Restaurant list, search, filters, suggestions |
| `Menu.tsx` | 192 | One restaurant's menu, blocked-dish reasons |
| `Chat.tsx` | 476 | Genie chat, tool-call lines, composer, voice |
| `CartPanel.tsx` | 211 | Sticky cart, steel-tiffin tiers, totals, preview |
| `Tracking.tsx` | 238 | Order lifecycle stepper, live SSE status |
| `Group.tsx` | 492 | Shared-link group order, members, host controls |
| `Connect.tsx` | 227 | Connect-your-AI: test token, MCP snippet, tool list |
| `Profile.tsx` | 207 | Diet/allergen/budget profile, preference memory |
| `FoodArt.tsx` | 953 | Generated SVG plate art per cuisine (12 palettes) |
| `bits.tsx` | 140 | Shared bits: DietMark, Stepper, ConfettiLite, StarRating |

Plus `src/client/App.tsx` (508, shell/header/nav/routing) and
`src/client/styles.css` (2,458 lines — note the two-layer structure
below).

## What looks weak (verified in current code, file + line)

1. **Two design layers stacked in one stylesheet.** `styles.css`
   lines 1–~1185 are the original system; a "Premium design system
   v2" layer starts at line ~1187 and redefines tokens and
   components. Anything not redefined in v2 silently keeps v1
   values. This is the root cause of most items below. (Prompt 4/5/6)
2. **Duplicate `.primary-btn`.** Defined at `styles.css:127` +
   `:141` (v1: flat beet, 6 px radius) and again at `:1279` +
   `:1296` (v2: gradient, 12 px radius). Same for
   `.secondary-btn`, `.danger-btn`, `.add-btn`. Which one wins
   depends on cascade order, not intent. (Prompt 4)
3. **Gradient tokens everywhere.** `--grad-primary`, `--grad-deep`,
   `--grad-amber` defined `styles.css:1212-1214`, used in 13+
   places (`:1297` primary button, `:1327` stepper, `:1394`,
   `:1498`, `:1504`, `:1557`, `:1707`, `:1734` genie avatar,
   `:1814`, `:1967`, `:2198`, `:2207`, …). Body also has layered
   radial/linear gradient washes (`:1217-1221`). (Prompt 5)
4. **Colour roles not disciplined.** Beet appears 17 times in
   `styles.css` — main action, but also focus outline (`:88`),
   add-button text/border (`:157-158`, `:1316`), cart badge,
   typing dots (`:1897`), avatar gradient. Leaf is used for
   secondary buttons and links as well as veg/safe. Two competing
   "main action" colours on chat: green "Yes, place the order"
   next to beet "Preview order" and beet "Ask Genie". (Prompt 5)
5. **`ui-monospace` in the Connect snippet.** `styles.css:1182`
   (`textarea.snippet`) — only monospace left; breaks the Anek-only
   type system. (Prompt 6)
6. **Uppercase tracked eyebrow labels.** `.eyebrow`
   `styles.css:1256-1257` (0.14 em, uppercase), plus two more
   uppercase styles at `:1485-1486` and `:1823-1824` (chat
   "YOU"/"GENIE" labels). (Prompt 6)
7. **Type scale drift.** Body is 15.5 px (`:1222`), hero-sub
   16.5 px, h1 30 px, hero clamp to 42 px, plus 11.5/12.5/14/18/
   22/31 px one-offs — not the clean 13/15/17/21/28/36 scale.
   Prices do use tabular numbers (`.price`, `:1269`). (Prompt 6)
8. **Icon sizes/strokes inconsistent.** Lucide is used throughout
   (good), but sizes in code: 13, 14, 15, 16, 17, 18, 19, 20, 30,
   34, 40 px, and strokeWidth 1.6–2.5 in places
   (`bits.tsx:59,72,83,135` use 2.5). No single 1.75/20/24 rule,
   no licence note in `public/brand/` (folder doesn't exist).
   (Prompt 3)
9. **Logo is inline and inconsistent.** Header mark is a hand-drawn
   inline SVG in `App.tsx:297-…` (30 px, multi-colour tiers);
   favicon is a different, more detailed drawing in
   `public/favicon.svg` (gradient bg, glow, steam). No single
   source mark, no PNG fallback, no `public/brand/`. At 16 px the
   favicon tiers/clasp will muddy. (Prompt 2)
10. **Button states partial.** Hover exists (v2 `:1301` etc.),
    pressed is scale 0.97 (`:161-166`, v1 layer), disabled is
    opacity 0.55 with no reason text (`:167-170`), focus-visible
    is a 3 px copper ring (`:1273-1277`), not 2 px leaf. Most
    targets are ≥44 px (`min-height: 44px` in 14 places), but the
    tool-call toggle is 32 px (`:776`) and genie avatar 38 px
    (`:1731-1732`). (Prompt 4)
11. **Motion over budget in places.** Good: tiffin-drop 280 ms
    (`:617`), sheet-up 300 ms (`:1004`), msg-in 260 ms (`:1801`).
    Over: cart-badge-bounce 480 ms (`:2204`), confetti 1.7 s
    (`:2246`). Infinite: shimmer (`:1603`, `:1925`, `:2281`),
    dot-bounce (`:1898`), pulse-ring (`:1977`), food-art-steam
    (`:2172`) — steam runs even when nothing is loading.
    Reduced-motion is respected (`:1109`, `:2433`). (Prompt 7)
12. **Mobile header wraps awkwardly.** At 360 px the nav wraps
    "Profile" onto a second row and "Ask Genie" floats right
    (see `before/home-360.png`); filter card labels ("Cuisine",
    "FILTERS") align unevenly. Chat at 1440 px has a large empty
    middle band when the conversation is short
    (`before/chat-1440.png`).

## Already good (keep)

- One icon family (Lucide) in every component; **zero emoji used
  as icons** in `src/client/**` (verified by scan).
- Palette tokens exist (ink, deep, leaf, beet, turmeric, copper,
  chilli, cream, steel, surface) with WCAG ratios computed in the
  stylesheet header; weakest text pair 6.26:1.
- Anek font family throughout (except item 5), tabular prices.
- Axe: **0 violations** on home/menu/chat/tracking/group/connect
  at 360 px and 1440 px (today's run).
- Steel-tiffin signature in cart + header; blocked dishes shown
  with reasons; full totals before confirming; skip-link present
  (`App.tsx:286`); `prefers-reduced-motion` honoured.
- Tests 77/77 and `npm run build` pass on the audited build.

## Suggested order

As pasted: 2 logo → 3 icons → 4 buttons → 5 colour → 6 type →
7 motion → 8 verify. Note prompt 5 (remove gradients) and prompt 4
(merge `.primary-btn`) both touch the v1/v2 layering in item 1;
doing 4 before 5 avoids editing the same rules twice.
