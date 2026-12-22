# Final baseline (Phase 0, 2026-12-22)

Run locally on the current tree before the final push/deploy.

| Check | Result |
|---|---|
| `npm ci` | added 217 packages, exit 0 |
| `npm run typecheck` | pass, exit 0 |
| `npm run build` | pass (vite built in 689 ms) |
| `npm test` | 77 tests, 77 pass, 0 fail |
| `npm run eval` | official intents 40/40, 0 constraint violations; generated regression 42/42, 0 violations; LLM section skipped locally (no key in local env — live key is in Render only) |

## Secret scan

Working tree (tracked + unignored untracked) and full git history scanned
for `AIza`, `nvapi-`, `sk-`, `ghp_`, and passwords in URLs
(`://user:pass@`, `postgres://user:pass@`), reporting counts only.

- Working tree: 0 hits for every pattern.
- History: 0 hits, except one URL-password pattern match in
  `.env.example` (commit 7065be1) which is the documented
  `DATABASE_URL` placeholder (`USER`/`HOST`/`DATABASE`), not a real
  credential.
- No secret values were printed during the scan.

## Screenshots

42 screenshots in `docs/design/final-before/` (gitignored binaries):
home, menu, chat, tracking, group, connect, profile at 360 px and
1440 px for three profiles — veg + peanut allergy (Chennai),
non-veg (Bengaluru), and empty profile (no seeded token).

## Known state at baseline

- Live link still serves the 2026-12-21 build until the Phase 1 push.
- Five-second test not run (needs five people); script in
  `docs/design/FIRST-IMPRESSION.md`.
