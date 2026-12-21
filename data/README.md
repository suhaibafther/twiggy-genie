# Official dataset goes here

Phase 0 check (21 Dec 2026): this folder was empty and no official dataset
was found in the uploaded files. Until the official files (120 restaurants,
3,000 dishes as JSON/CSV, 40 sample intents) are added here, the app uses a
clearly labelled generated seed from `src/server/data.ts`.

When the official files arrive, only the adapter in `src/server/data.ts`
should need to change — the commerce core consumes the internal types in
`src/server/types.ts`, never raw dataset rows.
