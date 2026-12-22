# Creative audit (task 1) — internal names and template patterns

Baseline screenshots: `docs/design/creative-before/` — home, menu, chat,
tracking, group, connect, profile at 360 px and 1440 px (14 shots,
axe 0 violations on every combo). Chat was shot in rule-based mode:
the local server has no LLM key configured, so LLM-mode chat could not
be screenshotted here. Home/menu/chat/tracking/group/connect were shot
before task 0 landed; profile is unchanged by task 0.

Line numbers are current as of the task 0 commit.

## Internal names a user can see

1. **Chat tool-name chip** — `src/client/components/Chat.tsx:82`
   renders `<code className="tool-name">{call.name}</code>` in the
   summary line, so `preview_order` sits next to the plain phrase
   "Previewed the order total for your approval" (visible in
   creative-before/chat-1440.png). The expandable `<pre>` underneath
   (Chat.tsx:84) is the right home for the raw name and args.
   Fix in task 6: summary keeps the plain phrase only.
2. **Mode badge jargon** — `Chat.tsx:28-32`: "LLM mode",
   "Rule-based mode", "Fallback mode (LLM unavailable)", rendered at
   Chat.tsx:300. None of these say what the user gets.
   Fix in task 6: "Basic mode (no AI)" when no key is configured, and
   plain equivalents for the other two.
3. **"tools above are running live"** — `Chat.tsx:387` thinking line.
   "Tools" is builder language; the user sees steps, not tools.
4. **Footer MCP line** — `src/client/App.tsx:502`: "order from this
   UI, from Genie chat, or from any AI assistant over MCP. Guardrails
   are enforced in code, not in a prompt." True, and it is the pitch —
   but "MCP" and "prompt" mean nothing to a hungry visitor. Keep the
   idea, plain words (task 8 voice pass).
5. **Profile MCP line** — `src/client/components/Profile.tsx:42`:
   "any AI assistant ordering over MCP with your token." Same fix;
   the Connect page is where MCP belongs.
6. **"Guardrails" as a noun everywhere** — Home eyebrow
   (`Home.tsx:246`), Profile heading (`Profile.tsx:39`), chat typing
   line (`Chat.tsx:397`), save notice (`App.tsx:455`), 404 copy
   (`App.tsx:427`). The word describes the mechanism, not the benefit.
   Task 0's seal already says it better: veg, no peanut, checked.
7. **Connect page tool list** — `Connect.tsx:8-15, 102-103` shows all
   eight tool names and the confirmation-id flow. This is the one
   place internal names are allowed to stay; no change.

## Generic template patterns

8. **Orange eyebrow label on every screen** — `.eyebrow` in
   `styles.css` (copper, 13 px, weight 800) used at Home.tsx:245
   "Guardrail-checked ordering", Tracking.tsx:96, Group.tsx:86,
   Connect.tsx:76, Profile.tsx:36. It is the classic template label:
   small coloured kicker above every heading, saying less than the
   heading under it. Task 5 removes the home one; the rest should
   follow the same rule.
9. **Chat gap** — quick-reply chips (`Chat.tsx:403` `.quick-row`) sit
   outside the scrolling message list (`.chat-scroll` is `flex: 1`),
   so at 1440 px there is a large empty band between the preview card
   and the "Yes, place the order" / "Not yet" chips
   (creative-before/chat-1440.png). Fix in task 6: chips directly
   under the last message.
10. **Cart dish names wrap to 2–3 lines** — "Rava / Upma",
    "Mysore / Masala / Dosa" in creative-before/home-1440.png. The
    stepper is two 44 px buttons plus quantity (`styles.css:234-265`,
    ~124 px) inside a narrow cart column, and `.cart-item-name`
    (`styles.css:720`) gets what is left. Fix in task 7.
11. **Suggestion and cart thumbs look like one brown dish icon** —
    FoodArt already maps cuisine palettes and is used in restaurant
    rows (`Home.tsx:435`), menu (`Menu.tsx:144`), suggestions
    (`Home.tsx:375`) and cart (`CartPanel.tsx:156`), but at thumb size
    the South Indian rows all read as the same brown bowl
    (creative-before/home-1440.png). Task 3: verify all 12 palettes
    are distinct at 36 px and 46 px, not just present.
12. **Hero was text-only** — before task 0 the home hero was eyebrow +
    heading + sub-line on flat cream, interchangeable with any food
    app. Task 0 added the sealed tiffin; task 2 (hero tiffin tiers
    matching cart) and task 4 (turmeric band) finish the signature.
13. **Empty states are correct but flat** — cart empty
    (`CartPanel.tsx` empty note), tracking nothing-ordered, closed
    restaurant note (`Menu.tsx:113`, Home closed note). Plain and
    honest, no brand voice yet. Task 8.
14. **Header diet chip duplicates the seal** — `App.tsx` diet chip
    shows "Chennai · Veg · no peanut" and task 0's seals repeat it in
    the hero. Deliberate for now (chip is navigation to profile, seal
    is the promise), but worth one look in task 2 so the first screen
    does not say the same thing twice in the same words.

## Already good, do not redo

- Plain tool phrases exist (`Chat.tsx` toolLabel): "Checked your
  cart", "Previewed the order total for your approval". Task 6 only
  removes the raw name beside them.
- "Yes, place the order" is beet and "Not yet" is turmeric already
  (colour prompt 5); task 6 keeps them.
- No gradients, no emoji icons, no all-caps labels, no monospace
  (design prompts 1–8). Palette tokens and Anek throughout.
- Axe 0 violations on all 14 baseline combos; weakest text pair
  5.81:1 (prompt 8 contrast table).

## Honest rating before tasks 2–9

Design 8/10, creativity 6/10, as the prompt states. Task 0 moves the
first screen; the rest of the app still reads clean-generic until the
hero tiffin, turmeric band, chat clean-up and voice pass land.
