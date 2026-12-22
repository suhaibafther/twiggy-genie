# Twiggy Genie brand mark

One mark, one source: `logo.svg` in this folder — a steel tiffin
carrier (handle, three tiers, centre clasp) with a leaf sprouting
from the top tier. Single colour leaf `#0B5D43` (palette token
`--leaf`); the wordmark "Twiggy Genie" sits next to it in ink
`#0E1F1A` (`--ink`) in Anek in the header, not baked into the SVG.
Bold silhouette, 2-unit gaps: checked readable at 16 px, 32 px and
180 px (preview in `docs/design/logo-preview.png`, local only).

Where it is used:

- Header: `<img src="/brand/logo.svg">` in `src/client/App.tsx`
  next to the ink wordmark.
- Favicon: `public/favicon.svg` — the same paths on a cream
  `#FBF6EC` (`--cream`) rounded tile, so it reads on light and
  dark browser chrome. Linked from `src/client/index.html`.
- PNG fallbacks: `public/favicon.png` (32 px) and
  `public/apple-touch-icon.png` (180 px).

The PNGs are binary and the GitHub snapshot push is UTF-8 only, so
they are generated, not hand-maintained. Regenerate them from
`public/favicon.svg` any time the mark changes:

```sh
node scripts/brand-png.mjs
```

(Uses the Playwright Chromium already in devDependencies.)
