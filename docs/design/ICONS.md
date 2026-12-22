# Icons — Prompt 3 (22 Dec 2026)

One icon set: **Lucide** via `lucide-react` (already the set in every component; re-verified zero emoji used as icons in `src/client/**`). Licence note: `public/brand/LICENSE.md`.

## The standard

- Stroke width **1.75** on every Lucide icon (was 1.6–3, mostly the 2 default).
- Size **20 px** — navigation, headings, action/icon buttons, search field.
- Size **24 px** — cart (mobile cart bar, cart panel heading, shared-cart heading).
- Size **16 px** — inline/meta only: beside small text, chips, labels, tool-call lines, tracking steps, add/stepper controls. Justified exception to the 20 px rule so icons sit on the text baseline instead of towering over 13–15 px labels.
- Empty-state/hero exceptions: **30/34 px** empty states, **40 px** 404.
- FoodArt plate motifs (**46/36/22 px** by variant) are illustration, not UI icons — sizes kept, stroke set to 1.75.
- Colour **currentColor** everywhere: no `color` props on any icon. Semantic colour comes from the parent (e.g. leaf for veg/safe, chilli for blocked, copper star fill via `fill="currentColor"`); FoodArt motif colour is the cuisine palette, part of the illustration.
- Hand-drawn SVGs are not Lucide and keep their own strokes: DietMark (`bits.tsx`), steel-tiffin tiers (`CartPanel.tsx`), FoodArt plate art, brand logo (`public/brand/logo.svg`).

## Every icon usage (72 call sites; dynamic `Icon` rows cover the icon arrays noted)

| Icon | Where | Old size/stroke | New size/stroke | Tier |
|---|---|---|---|---|
| Icon | `src/client/App.tsx:279` | 17 / 2.2 | 20 / 1.75 | nav/heading/action |
| MapPin | `src/client/App.tsx:307` | 15 / 2.2 | 16 / 1.75 | inline/meta |
| Leaf | `src/client/App.tsx:310` | 15 / 2.2 | 16 / 1.75 | inline/meta |
| Sparkles | `src/client/App.tsx:328` | 17 / 2.2 | 20 / 1.75 | nav/heading/action |
| X | `src/client/App.tsx:337` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Compass | `src/client/App.tsx:404` | 40 / 1.7 | 40 / 1.75 | 404 hero (exception) |
| UtensilsCrossed | `src/client/App.tsx:418` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| ShoppingBag | `src/client/App.tsx:461` | 18 / 2.2 | 24 / 1.75 | cart |
| ShieldCheck | `src/client/App.tsx:481` | 16 / 2.2 | 16 / 1.75 | inline/meta |
| ReceiptText | `src/client/components/CartPanel.tsx:133` | 20 / 2 (default) | 24 / 1.75 | cart |
| ShoppingBag | `src/client/components/CartPanel.tsx:148` | 30 / 1.8 | 30 / 1.75 | empty state (exception) |
| ShieldCheck | `src/client/components/CartPanel.tsx:201` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Trash2 | `src/client/components/CartPanel.tsx:205` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Icon | `src/client/components/Chat.tsx:79` | 14 / 2.4 | 16 / 1.75 | inline/meta |
| Sparkles | `src/client/components/Chat.tsx:293` | 19 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Volume2 | `src/client/components/Chat.tsx:309` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Sparkles | `src/client/components/Chat.tsx:343` | 14 / 2 (default) | 16 / 1.75 | inline/meta |
| Bike | `src/client/components/Chat.tsx:389` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Check | `src/client/components/Chat.tsx:412` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Mic | `src/client/components/Chat.tsx:458` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| SendHorizontal | `src/client/components/Chat.tsx:463` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| PlugZap | `src/client/components/Connect.tsx:77` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Wrench | `src/client/components/Connect.tsx:89` | 20 / 2 (default) | 20 / 1.75 | nav/heading/action |
| KeyRound | `src/client/components/Connect.tsx:110` | 20 / 2 (default) | 20 / 1.75 | nav/heading/action |
| KeyRound | `src/client/components/Connect.tsx:175` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Bot | `src/client/components/Connect.tsx:195` | 20 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Check | `src/client/components/Connect.tsx:211` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Copy | `src/client/components/Connect.tsx:213` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Icon | `src/client/components/FoodArt.tsx:949` | ICON_SIZE[variant] / 1.7 | ICON_SIZE[variant] / 1.75 | illustration motif (exception) |
| Users | `src/client/components/Group.tsx:87` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| UserPlus | `src/client/components/Group.tsx:201` | 20 / 2 (default) | 20 / 1.75 | nav/heading/action |
| UserPlus | `src/client/components/Group.tsx:243` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| ShoppingBag | `src/client/components/Group.tsx:250` | 20 / 2 (default) | 24 / 1.75 | cart |
| ShoppingBag | `src/client/components/Group.tsx:255` | 30 / 1.8 | 30 / 1.75 | empty state (exception) |
| Minus | `src/client/components/Group.tsx:285` | 17 / 2 (default) | 16 / 1.75 | inline/meta |
| Plus | `src/client/components/Group.tsx:306` | 17 / 2 (default) | 16 / 1.75 | inline/meta |
| Search | `src/client/components/Group.tsx:441` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| SearchX | `src/client/components/Group.tsx:446` | 30 / 1.8 | 30 / 1.75 | empty state (exception) |
| Plus | `src/client/components/Group.tsx:481` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| Sparkles | `src/client/components/Home.tsx:84` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Search | `src/client/components/Home.tsx:104` | 19 / 2.2 | 20 / 1.75 | nav/heading/action |
| Search | `src/client/components/Home.tsx:115` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| SlidersHorizontal | `src/client/components/Home.tsx:121` | 16 / 2 (default) | 20 / 1.75 | nav/heading/action |
| X | `src/client/components/Home.tsx:188` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Plus | `src/client/components/Home.tsx:228` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| SearchX | `src/client/components/Home.tsx:252` | 34 / 1.8 | 34 / 1.75 | empty state (exception) |
| Clock3 | `src/client/components/Home.tsx:293` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| MapPin | `src/client/components/Home.tsx:297` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Bike | `src/client/components/Home.tsx:300` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| ArrowLeft | `src/client/components/Menu.tsx:64` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Clock3 | `src/client/components/Menu.tsx:101` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| MapPin | `src/client/components/Menu.tsx:105` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Bike | `src/client/components/Menu.tsx:108` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| UtensilsCrossed | `src/client/components/Menu.tsx:130` | 34 / 1.8 | 34 / 1.75 | empty state (exception) |
| ShieldAlert | `src/client/components/Menu.tsx:162` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| Ban | `src/client/components/Menu.tsx:169` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| ShieldCheck | `src/client/components/Profile.tsx:37` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| Leaf | `src/client/components/Profile.tsx:83` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| ShieldCheck | `src/client/components/Profile.tsx:102` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| Wallet | `src/client/components/Profile.tsx:119` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| Save | `src/client/components/Profile.tsx:135` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Heart | `src/client/components/Profile.tsx:145` | 20 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Trash2 | `src/client/components/Profile.tsx:201` | 16 / 2 (default) | 16 / 1.75 | inline/meta |
| MapPin | `src/client/components/Tracking.tsx:97` | 15 / 2 (default) | 16 / 1.75 | inline/meta |
| PackageCheck | `src/client/components/Tracking.tsx:119` | 34 / 1.8 | 34 / 1.75 | empty state (exception) |
| Check | `src/client/components/Tracking.tsx:167` | 15 / 3 | 16 / 1.75 | inline/meta |
| step.Icon (ReceiptText/ClipboardCheck/ChefHat/Bike/PackageCheck) | `src/client/components/Tracking.tsx:169` | 15 / 2.2 | 16 / 1.75 | inline/meta |
| XCircle | `src/client/components/Tracking.tsx:231` | 17 / 2 (default) | 20 / 1.75 | nav/heading/action |
| Plus | `src/client/components/bits.tsx:59` | 16 / 2.5 | 16 / 1.75 | inline/meta |
| Minus | `src/client/components/bits.tsx:72` | 18 / 2.5 | 16 / 1.75 | inline/meta |
| Plus | `src/client/components/bits.tsx:83` | 18 / 2.5 | 16 / 1.75 | inline/meta |
| Star | `src/client/components/bits.tsx:135` | 13 / 2.5 | 16 / 1.75 | inline/meta |

Dynamic arrays covered by single call sites: header nav (`App.tsx:279` — UtensilsCrossed, Sparkles, Users, Bot, UserRound), chat tool-call icons (`Chat.tsx:79` — Search, UtensilsCrossed, ShoppingBag, Eye, ReceiptText, Check, CircleX, ListOrdered), tracking steps (`Tracking.tsx:169`), FoodArt cuisine motifs (`FoodArt.tsx:949` — 40 food icons).
