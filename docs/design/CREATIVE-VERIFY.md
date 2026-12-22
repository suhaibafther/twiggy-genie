# Creative verification

Ratios computed programmatically (WCAG relative luminance) when each
task landed; later tasks append their own sections.

## Task 4 — turmeric band behind the home hero

Flat `--turmeric` (#f0b429) band, ink text. Every text pair inside
the band:

| Pair | Ratio | Requirement | Result |
| --- | --- | --- | --- |
| Hero title, ink #0e1f1a on turmeric (36px, large) | 9.16:1 | 3:1 | Pass |
| Hero sub-line, ink on turmeric (17px) | 9.16:1 | 4.5:1 | Pass |
| Eyebrow, deep #073b2c on turmeric (13px) | 6.74:1 | 4.5:1 | Pass |
| Seal labels, leaf #0b5d43 on white | 7.89:1 | 4.5:1 | Pass |
| Checked seal, white on leaf | 7.89:1 | 4.5:1 | Pass |
| Seal explanation, ink on turmeric (13px) | 9.16:1 | 4.5:1 | Pass |
| "+N more" label, deep on turmeric (13px) | 6.74:1 | 4.5:1 | Pass |
| Seal focus ring, leaf on turmeric (non-text) | 4.23:1 | 3:1 | Pass |

Rejected inside the band: copper eyebrow on turmeric is 3.36:1 and
the muted sub-line on turmeric is 4.20:1, both under 4.5:1, so the
band overrides them to deep and ink.

Task 5 removed the eyebrow from the band (and every other screen);
the guarantee line that replaced it is ink on turmeric, 9.16:1.

## Task 9 — final verification (with the genie mascot extra)

Screenshots: `docs/design/creative-after/` — home, menu, chat,
tracking, group, connect, profile at 360 px and 1440 px (14 shots,
gitignored), seeded the same way as the baseline: veg, no peanut,
3-dish cart, chat shot at the checkout preview in basic mode (no
LLM key locally), tracking after an explicit yes. Mascot shots in
`docs/design/creative-genie/` (home and chat at both widths, plus
reduced-motion home at both widths).

### Axe

Zero violations of any impact on every screen at both widths —
home, menu, chat, tracking, group, connect and profile at 360 px
and 1440 px (14/14 clean, so zero serious/critical).

### Contrast — hero labels, tiffin and genie

Ratios computed programmatically (WCAG relative luminance). Text
pairs first; the mascot and tiffin carry no text, so their pairs
are non-text (3:1 reference) and every pale fill is edged with a
deep outline, which is what carries the boundary.

| Pair | Ratio | Requirement | Result |
| --- | --- | --- | --- |
| Hero title, guarantee line, sub-line: ink #0e1f1a on turmeric | 9.16:1 | 4.5:1 (3:1 title) | Pass |
| "+N more" tier label: deep #073b2c on turmeric | 6.74:1 | 4.5:1 | Pass |
| Seal labels: leaf #0b5d43 on white | 7.89:1 | 4.5:1 | Pass |
| Checked seal: white on leaf | 7.89:1 | 4.5:1 | Pass |
| Genie vest and outlines: deep on turmeric band | 6.74:1 | 3:1 non-text | Pass |
| Genie turban and smoke tail: leaf on turmeric band | 4.23:1 | 3:1 non-text | Pass |
| Genie plume: beet #9e174e on turmeric band | 4.19:1 | 3:1 non-text | Pass |
| Genie jewel and cheeks: copper #9a4a08 on turmeric | 3.36:1 | 3:1 non-text | Pass |
| Genie sash and turban band: turmeric on deep vest | 6.74:1 | 3:1 non-text | Pass |
| Genie face: cream #fbf6ec on turmeric, deep outline | 1.73:1 fill, 6.74:1 outline | 3:1 non-text | Pass via outline |
| Tiffin lid and tiers: white on turmeric, ink-edged | 1.86:1 fill, 9.16:1 edge | 3:1 non-text | Pass via edge |
| Tiffin clasp: deep on white lid | 12.57:1 | 3:1 non-text | Pass |
| Chat avatar turban: leaf on turmeric ground | 4.23:1 | 3:1 non-text | Pass |

Weakest text pair in the hero is the deep "+N more" label at
6.74:1; every text pair clears AA with room. The palest fills
(cream face, white tiers) sit under 2:1 against the band on their
own and rely on their deep/ink outlines, which clear 6.74:1.

### Reduced motion (mascot)

Verified with Playwright `reducedMotion: "reduce"` at 360 px and
1440 px: `document.getAnimations()` returned no running
animations, the mascot's computed `animation-name` is `none`, and
the genie renders fully in its final state (178 px wide at 360 px,
236 px at 1440 px). The ambient float/wave/smoke loop is the
documented exception in docs/design/MOTION.md.

### Tests and build

`npm test` 77/77 pass; `npm run build` passes.

### Honest rating

Baseline was design 8/10, creativity 6/10; the aim was 9/9.

- **Design 8.5/10** — home, menu, chat and cart now read as one
  confident product, but profile, connect and tracking are still
  tidy-plain and the 360 px chat header crowds the speak-replies
  control, so it is not a clean 9 yet.
- **Creativity 8.5/10** — the genie rising from the sealed tiffin,
  tiers that mirror the cart, diet seals and plain warm voice give
  the first screen a real identity, while the inner screens carry
  that identity only lightly.

The five-second test has still not been run with a real visitor,
so both ratings are judged from the screenshots, not from watching
someone meet the app cold.
