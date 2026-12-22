# Voice (creative task 8)

How Twiggy Genie talks to a hungry visitor. Short version: plain, warm,
short sentences.

## Guidance

- **Say what the visitor gets, not how it works.** "Your diet and
  allergies are checked before anything is added" beats "guardrails
  enforced in code". Mechanism words (MCP, LLM, rule-based, prompt,
  token, UI) stay on the Connect page, where visitors come looking for
  them. Everywhere else, plain words.
- **Short sentences.** One idea each. If a line needs a dash and a
  second clause to survive, split it.
- **Warm, not cute.** Empty states name what is missing and the next
  step ("Nothing in your tiffin yet. Pick a dish from a menu…"). No
  filler ("Oops!", "Great news!"), no mascot voice.
- **No exclamation marks on errors or blocks.** A blocked dish or a
  closed restaurant is stated calmly, with the reason and what the
  visitor can still do.
- **Honest about state.** Closed is closed, empty is empty, nothing
  ordered is nothing ordered. Never dress a dead end up as a feature.
- **Second person, present tense.** "You can still look at the menu",
  not "menus remain available for browsing".

## Before and after (task 8)

| Where | Before | After |
| --- | --- | --- |
| Cart, empty | Your cart is empty. Browse a menu, or ask Genie for a dish by name. | Nothing in your tiffin yet. Pick a dish from a menu, or ask Genie for one by name. |
| Tracking, nothing ordered | No order yet. When you confirm one with Genie, its route will appear here. | Nothing ordered yet. Once you confirm an order, you can follow it here, step by step. |
| Home, closed restaurant | Closed now — cannot take orders. | Closed right now, so no orders just yet. You can still look at the menu. |
| Menu, closed restaurant | Closed now — this restaurant cannot take orders. You can still read the menu. | Closed right now, so no orders just yet. The menu is still here to read. |
| Footer | Twiggy Genie — order from this UI, from Genie chat, or from any AI assistant over MCP. Guardrails are enforced in code, not in a prompt. | Twiggy Genie — order here, ask Genie in chat, or let your AI assistant order for you. Your diet and allergies are checked before anything is added, every time. |
| Profile heading | Your profile and guardrails | Your profile, diet and allergies |
| Profile intro | These settings are enforced in code on every menu, cart and order — in this UI, in Genie chat, and for any AI assistant ordering over MCP with your token. | We check these on every menu, cart and order. That holds here, in Genie chat, and when your AI assistant orders for you. |
| Profile, no favourites | No favourites yet. They appear here after your first order. | No favourites yet. After your first order, the dishes you love will show up here. |
| Profile page title | Your profile & guardrails · Twiggy Genie | Your profile, diet and allergies · Twiggy Genie |
| Profile saved notice | Profile saved. Your guardrails now use these settings everywhere. | Profile saved. We will check these settings on every dish from now on. |
| 404 page | Your cart and guardrails are untouched | Your cart and food rules are untouched |
| Home seal explanation | Every dish is checked against veg, no peanut in code before it can enter your cart. A dish that breaks the seal is blocked with the reason, even if an AI assistant asks for it. | Every dish is checked against veg, no peanut before it can enter your cart. A dish that breaks the seal is blocked, with the reason shown. That holds even if an AI assistant asks for it. |
| Connect, add-to-cart line | Add a dish — diet/allergen guardrails enforced in code | Add a dish — diet and allergies checked before it lands |
| Connect intro | The same guardrails apply: your diet and allergens are enforced in server code, whichever assistant is calling. | The same checks apply either way. Your diet and allergies are checked before anything is added, whichever assistant is asking. |
| Connect, test token | It creates a fresh test user with those guardrails | It creates a fresh test user with those food rules |

Chat wording changed earlier in task 6 follows the same rules: mode
badge "AI mode" / "Basic mode (no AI)" / "Basic mode (AI unavailable)",
step lines like "Checked your cart total", and "Your diet and allergies
are checked before anything is added" while Genie works.

The Connect page keeps MCP and the eight tool names on purpose: that is
the one screen where visitors come to wire up an assistant, so the
technical words are the content there.

## Canonical lines (final phase 6)

Five lines, used word for word wherever they appear:

1. "Preview order" — the cart button that asks Genie for a preview.
2. "Checked your cart total" — the plain step line after a preview.
3. "Nothing is ordered until you say yes" — the cart assurance, and
   "Preview sealed. Nothing is ordered until you say yes." once the
   tiffin clasp closes on a preview.
4. "Your diet and allergies are checked before anything is added" —
   the guarantee, in the footer and while Genie works.
5. "Your session expired, so we started a new one. Nothing was
   ordered." — when a stale session is replaced (S8).

The preview delight matches line 3: on preview the cart tiffin's
clasp swings shut and seals (320 ms, transform only, still under
reduced motion); any edit opens it again, and it stays shut once an
order is placed.
