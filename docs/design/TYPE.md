# Typography (prompt 6)

Scale: **13 / 15 / 17 / 21 / 28 / 36 px only**. Body 15px, line-height 1.5.
Font: Anek everywhere, including code and the Connect snippet (no monospace).
No uppercase, widely tracked labels. Prices and totals use tabular numbers
(`.price`, `.totals`, `.eta-big`).

## Old → new

| Element | Old | New | Reason |
|---|---|---|---|
| body | 15.5px | 15px / 1.5 | scale + body spec |
| h1 (v2 layer) | 30px | 28px | scale |
| .hero-title | clamp(30px, 4.4vw, 42px) | 36px | top of scale; no fluid off-scale sizes |
| .hero-title (≤480px) | 31px | 28px | scale |
| .hero-sub | 16.5px | 17px | scale |
| .eyebrow | 12.5px, uppercase, 0.14em tracking | 13px, sentence case, normal tracking | remove uppercase tracked label style |
| .wordmark | 22px | 21px | scale |
| .filter-label | 13px, uppercase, 0.08em | 13px, sentence case | remove uppercase tracked label style |
| .cuisine-tag | 12.5px | 13px | scale |
| .restaurant-meta | 14px | 13px | meta text tier |
| .nav-btn (≤480px) | 14px | 13px | scale; also helps 360px header fit |
| .totals-grand | 18px | 17px | scale |
| .msg-who | 11.5px, uppercase, 0.09em | 13px, sentence case | remove uppercase tracked label style |
| .md code | 0.92em (≈13.8px) | 13px, Anek | scale + no monospace |
| .tool-name | 11.5px | 13px | scale (smallest tier) |
| .chat-hint | 12.5px | 13px | scale |
| textarea.snippet (Connect) | ui-monospace | inherit (Anek) | no monospace |
| code (all) | browser-default monospace | inherit (Anek) | no monospace |

Already on scale and unchanged: h2 21, h3 17, .small/meta 13, .eta-big 36,
prices 15/17, snippet 13, tool-list code 15.

Exceptions: none. Every `font-size` in `src/client/styles.css` is now one of
13/15/17/21/28/36px (verified by grep; no inline `fontSize` in components).

## Rupee sign

₹ (U+20B9) is in the Anek Tamil/Devanagari subsets bundled via Fontsource,
so it renders in Anek, not a fallback. Verified visually in the after
screenshots (menu prices, cart totals, home price-for-two at 360/1440).
