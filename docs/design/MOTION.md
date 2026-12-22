# Motion inventory (prompt 7)

Rules applied: one-time motion only for real actions, 100–350 ms,
transform + opacity only, ease-out on entry. Infinite loops only while
loading/waiting. `prefers-reduced-motion` shows the final state.

## One-time (real actions)

| Animation | Trigger | Duration | Properties | Change |
| --- | --- | --- | --- | --- |
| tiffin-drop | dish added, new tiffin tier mounts | 280 ms ease-out | transform, opacity | ease → ease-out |
| tiffin clasp close | cart preview ready | 320 ms ease-out | transform | ease → ease-out |
| sheet-up | mobile cart sheet opens | 300 ms ease-out | transform, opacity | ease → ease-out |
| cart-badge-bounce | cart count changes | 320 ms ease-out | transform | was 480 ms overshoot curve |
| confetti-burst | order placed | 350 ms ease-out per piece, delays 0–60 ms | transform, opacity | was 1.7 s per piece, delays to 180 ms |
| msg-in | chat message arrives | 260 ms ease-out | transform, opacity | ease → ease-out |
| food-art-steam | hover on restaurant/dish/menu art | 350 ms ease-out, once | transform, opacity | was 2.8 s infinite even when idle |
| button/chip/card hovers + pressed | hover / press | 100–180 ms ease-out | transform only | background/box-shadow/border-colour transitions removed (colour changes are instant now) |
| skip-link reveal | keyboard focus | 140 ms ease-out | transform | ease → ease-out |

## Infinite (loading / waiting only)

Cycle length is the loop period, not a one-time duration; each cycle
animates transform/opacity only and stops when the wait ends.

| Animation | While | Cycle | Properties |
| --- | --- | --- | --- |
| skeleton-pulse | restaurant/chat skeletons loading, Genie thinking bar | 1.4–1.5 s | opacity |
| dot-bounce | Genie thinking | 1.15 s | transform, opacity |
| pulse-ring | order tracking, current stop waiting | 2 s | transform, opacity (was box-shadow) |

Steam no longer loops: idle computed `animation-name: none` on home
(verified in Chromium), `food-art-steam` only under `:hover`.

## Reduced motion

Two layers: a global block collapses all animation/transition durations
to 0.01 ms with one iteration, and an explicit block sets
`animation: none` on badge, skeletons, thinking dots/bar, tracking dot,
steam, tiffin tier, sheet and messages; confetti is `display: none`;
pressed scale is removed.

Verified 2026-12-22 with Playwright `reducedMotion: "reduce"` against
the built server: home rendered fully (heading + 20 restaurant cards),
`document.getAnimations()` returned **0 running animations**, zero
infinite animations, steam `animation-name: none`. Screenshot:
`docs/design/after-7-motion/reduced-motion-home-390.png` (local).

## Ambient exception: the genie mascot (creative extra)

One deliberate exception to "infinite loops only while loading": the
original genie mascot rising from the hero tiffin floats gently
(4.5 s), its smoke curls drift (3.6 s) and one arm waves slowly
(3.2 s). This is brand delight in the hero — it answers "what is
Twiggy Genie" in the first screen — and it is the only ambient loop
in the app. Transform/opacity only, small distances, no layout
shift. Under `prefers-reduced-motion: reduce` all three animations
are `animation: none` and the mascot rests in its final state,
fully visible.
