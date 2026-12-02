# Redesign log

## Environment and branch
- Repo `stew`, branch `feature/redesign` cut from the staging tip `80945e3`; tag `pre-redesign` points at the same commit (it already existed and was verified, not recreated).
- `main` and `staging` were not touched. Nothing deployed. Vercel, Render and Brevo were not opened.
- Backend is read-only. Run locally from `stew_backend` with env overrides in the process only (nothing written to `.env`):
  `DEBUG=True APP_ENV=development PAYSTACK_ALLOW_MOCK=True PAYSTACK_SECRET_KEY= PAYSTACK_PUBLIC_KEY= BREVO_API_KEY= EMAIL_BACKEND=...console...
  CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173`, local sqlite DB, `manage.py seed_data --demo`.
  (`THROTTLE_*_PER_MIN` were raised so the global DRF throttle does not hide UI problems; the per-account login lockouts stay on and the test helper clears `RateLimitBucket` before runs.)
- Demo credentials come from the backend README and live only in the gitignored `.env.qa`. OTPs are read from the local backend console log; saved evidence redacts emails and codes.

## Tooling and dependency decisions
| Item | Version | Where | Why | Size / license | Notes |
|---|---|---|---|---|---|
| `@playwright/test` | 1.65.1 (exact) | devDependency | journeys, screenshots | Apache-2.0 | newest release that is >= 2 weeks old (published 2026-11-13). Uses the installed Chrome (`channel: chrome`), no browser download. |
| `@axe-core/playwright` | 4.14.0 (exact) | devDependency | accessibility sweep | MPL-2.0 | published 2026-10-15; pulls `axe-core` 4.14.x |
| `lighthouse` | 13.6.0 | `npx` only, **not** in package.json | mobile scores | Apache-2.0 | published 2026-10-27 |
| `modern-web-guidance` | **1.0.1** | `npx` only, **not** in package.json | scan + retrieve | see package | `@latest` was 1.0.3 (published 2026-11-30, under two weeks), so 1.0.1 (2026-11-16) was used. |
No runtime dependency was added. `npm audit --omit=dev` shows the same 2 high findings before and after (build-time `workbox-build` chain); they were present at baseline.

## Guides retrieved (ids)
dialog, dark-mode, responsive-design, motion, forms, accessibility, persistent-toast-notifications, autofill-sign-in-form,
autofill-sign-up-form, optimize-image-priority, accessible-error-announcement, respect-os-text-scale.

## Deviations and decisions not covered by the brief
1. Palette: teal kept as the action colour, warm cream canvas and paprika accent added (see DESIGN_BRIEF).
2. Landing used `bg-on-brand` as a dark panel colour; `on-brand` now means "text on brand fill" (white), so Landing uses a new `brand-ink` token to stay dark.
3. Global `scrollbar-width: none !important` removed (it hid scrollbars on desktop and is an accessibility problem). Horizontal chip rows still use `.no-scrollbar`.
4. Toast duration 3.5 s -> 5 s (users need time to read money-related messages).
5. `<Field>` keeps the old wrapping `<label>` for non-text controls (file inputs, custom widgets); text controls use `htmlFor`.
6. Playwright field locators use react-hook-form `name` attributes for password fields because those are stable across restyles.

## Slice log
Filled in as slices land (one commit per slice).

### Slice 0 (Gate 1)
Tokens, primitives, Customer/Dash layouts, Discover + MealCard, vendor Orders. One chat-visible incident: the first journey run after the
redesign failed J6 because the shared demo customer had hit the backend's real cap of 5 paid cancellations per day from repeated test runs
(not a UI regression). Lifecycle journeys now create a fresh customer per run. Also added: `restock()` so demo dishes never reach 0 left,
and a rate-limit reset before the J2 auth tests. Extra tag `pre-redesign-baseline` marks the commit that holds the tests and baseline evidence.
Lighthouse could not attach to a Playwright-driven Chrome in this environment; anonymous pages use standalone Lighthouse, signed-in pages use
Playwright web-vitals under 4x CPU and 1.6 Mbps/150 ms throttling (`e2e/lighthouse.mjs`).
