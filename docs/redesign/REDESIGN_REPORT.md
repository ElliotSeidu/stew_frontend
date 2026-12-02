# STEW redesign report (redesign-rc1)

Branch `feature/redesign`, cut from staging tip `80945e3` (tag `pre-redesign`). Baseline tests and metrics: tag `pre-redesign-baseline`.
All numbers below come from the local backend with demo data (`DEBUG=True`, `PAYSTACK_ALLOW_MOCK=True`, empty Paystack keys) and a production build (`vite build` + `vite preview`).
Nothing in this report was measured on the live site; live checks are in `docs/redesign/live/` (Phase 5) and `MERGE_LOG.md`.

## 1. What changed
Design tokens (warm cream canvas, teal actions, paprika accent, light and dark), shared primitives (native `<dialog>` Modal, accessible Field, status toast, Banner, TableWrap, skeletons),
customer and dashboard navigation (bottom bar with icon and label), restyled Discover, meal card, vendor orders, admin tables (cards on phones), skip link and per-route titles.
Props, state logic, API calls and polling were not changed. One runtime dependency changed: `react-router-dom` 7.18.4 -> 7.18.5 (security patch, see section 6).

## 2. Parity checklist
"Test" names a Playwright test in `e2e/` and the evidence file. "Code unchanged" means the code path was not edited (git diff) and no test covers it; that is weaker evidence and is marked.

| Preserved feature | Proof |
|---|---|
| Routes and URLs | `e2e/screens.spec.js` visits all 41 routes in 4 viewport/theme combos (164 passes, `after-prod/sweep-run.txt`); `App.jsx` route table unchanged apart from titles and skip link |
| `src/lib/api.js` contract | file untouched (`git diff 80945e3 -- src/lib/api.js` is empty); every journey exercises it |
| Auth, token storage, logout clears storage + server revoke | J2 `logout clears storage and revokes the token server-side` (`after-prod/journeys-run.txt`) |
| Mid-session 401 handler | J10 suspended user (clears `stew.token`/`stew.me`, returns to login) |
| Pay-first (Awaiting payment with Pay and Cancel; vendor never sees unpaid) | J4, J5 |
| Pre-payment review step with confirmation checkbox | J4 (button disabled until both checkboxes ticked) |
| Cancel and refund UX | J5 (unpaid), J6 (paid: refund text, cancelled badge) |
| Vendor "Received N min ago" label | J4 (vendor sees age text); single shared ticker: code unchanged (`nowTick` in `Vendor.jsx`, not covered by a test) |
| Cancelled orders leave live views, timers cleaned up | J6 checks API state; vendor card removal in the UI and interval cleanup: code unchanged, **not covered by a UI test** |
| Polling intervals and hidden-tab pause | polling counts recorded before and after: customer orders 9 requests / 25 s, vendor dashboard 5 orders + 5 payouts / 25 s, identical (`before/journeys` vs `after-prod/journeys`); hidden-tab guard code unchanged, not exercised |
| Handoff code visible to customer only | J7 (customer API has 6 digits, vendor API null, code on customer page) |
| Chat phone masking and review notices | code unchanged; the notice text is visible in the J6 failure snapshot; **no dedicated test** |
| No phone/email of the other party in the UI | J7 asserts no phone pattern and no vendor email in the customer order page; other screens not scanned |
| Pending-vendor banner and disabled controls | J3 (`vendor-pending-banner`, Kitchen open switch disabled) |
| One "Order food" beside the theme switcher, none by the Open toggle | `extra.spec.js` "vendor header has exactly one Order food button" |
| Admin Conversations (reason first) | `extra.spec.js` "admin Conversations": no fetch until a reason is submitted, the select is required, the chosen reason is sent (`reason=fraud`) |
| Admin Security tab, refund attention list | J9 and sweep (page loads, no axe findings); list content not asserted |
| Dispute resolve double-click guard | J8 (exactly one POST) |
| Staging banner when `VITE_APP_ENV=staging` | markup unchanged apart from colours; the built bundle with `VITE_APP_ENV=staging` contains the banner and noindex meta (`build-staging-style.txt`); **verified visually only on the live site (Phase 5)** |
| Build fails without `VITE_API_URL` | run: `VITE_API_URL= vite build` prints `[STEW BUILD ERROR]` (this session) |
| Mock mode off in production builds | `api.js` unchanged; production-style bundle contains the Render URL and no `localhost` API reference (`localhost` appears once as react-router's internal base-URL constant) |
| ChunkErrorBoundary and lazy Admin/Vendor/Orders | build output still has separate `Orders`, `Admin`, `Vendor` chunks; boundary code unchanged, failure path not exercised |
| Service worker rules (no `/api` cache) | `sw.js` untouched; precache + navigation fallback with `/api` denylist (section 7) |
| `vercel.json` | untouched (`git diff 80945e3 -- vercel.json` empty) |
| Analytics events without PII | `analytics.js` untouched |
| Legal text | wording untouched; legal routes in the sweep show no axe findings |
| Existing `data-testid`/`aria-label` hooks | `staging-banner`, `awaiting-payment-card`, `vendor-pending-banner`, `mock-paystack-modal`, `mock-pay-confirm`, `mock-pay-close` all used by passing tests. New accessible names were added (e.g. `Add <dish> to tray`) that start with the old visible text. |
| Security regression: no `dangerouslySetInnerHTML`/`innerHTML`/`eval`, XSS strings inert | grep over `src/` is empty (note: `TableWrap` sets only `data-label` attributes via `setAttribute`); J11 (hostile dish name renders as text, `window.__xss` undefined) |
| No CSP report-only violations | `csp: []` in every sweep JSON (note: vite preview does not send the CSP header, so this checks console only; headers are verified on the live site) |
| No source maps | `find dist -name "*.map"` = 0 |

## 3. Journey and check results (production build)
| Suite | Viewports | Result | Evidence |
|---|---|---|---|
| Baseline journeys (unchanged code) | 375, 1280 | 34/34 | `baseline/journeys-run.txt` |
| Journeys J1-J11 + polling | 375, 360, 1280 | 49/50 in the full run; the one failure (J2 logout, 1280) was the local SQLite returning "database is locked" on `POST /auth/logout/` (backend log shows one 500); the same group passed 3/3 on rerun | `after-prod/journeys-run.txt` |
| Route sweep, light and dark | 375, 1280 | 164/164 pass; 0 serious/critical axe shots (baseline: 27 shots on 11 routes); 0 horizontal overflow; 0 CSP console messages | `after-prod/sweep-summary.txt` |
| Keyboard-only (skip link, login, Add by Enter, dialog Esc and focus return) | 375 | pass | `extra.spec.js` |
| Offline mid-checkout (no false success, retry works) | 375 | pass | `extra.spec.js`, `extra-offline-checkout.mobile.light.png` |
| Reduced motion (dialog and skeleton animation `none`) | 375 | pass | `extra.spec.js` |
| 320 px and 640 px layouts, 16 routes, no horizontal scroll | 320, 640 | pass after fixing vendor earnings and four admin pages | `extra.spec.js` |
| Slow 3G (400 kbps, 400 ms): skeleton then content; blocked API shows Retry | 375 | pass (`slow3g.contentMs` in `extra-results.json`) | `extra-slow3g-skeleton.mobile.light.png`, `extra-error-retry.mobile.light.png` |
| Chromium / Firefox / WebKit smoke (landing, login, discover, cart, vendor orders, 11 admin tabs) | 375 | 48/48 | `after-prod/crossbrowser/` |
| Dark mode | covered by the sweep | pass | |
| 200% zoom | emulated as 320/640 CSS px layouts (same effective width); no real browser zoom run | partial | |
| Vendor and customer side by side (pay-first, cancel removal) | J4 opens a second browser context for the vendor; J6 verifies cancel via API | partial: card removal in the vendor UI not asserted | |

## 4. Lighthouse and web vitals (mobile; anonymous pages use Lighthouse 13.6.0, signed-in pages use Playwright with 4x CPU and 1.6 Mbps / 150 ms)
| Page | Before | After |
|---|---|---|
| Landing | perf 54, a11y 95, BP 0, SEO 92, LCP 5.8 s | perf 64, **a11y 100**, BP 100, SEO 92, LCP 6.0 s |
| Login | perf 80, a11y 100, BP 100 | perf 83, a11y 100, BP 100 |
| Signup | perf 82, a11y 100, BP 96 | perf 85, a11y 100, BP 0 (see note) |
| Discover (signed in) | LCP 2.7 s, CLS 0, 17 requests | LCP 1.9 s, CLS 0.001, 16 requests |
| Orders (signed in) | LCP 3.4 s, CLS 0 | LCP 3.0 s, CLS 0 |
| Vendor orders (signed in) | LCP 3.5 s, CLS 0 | LCP 3.1 s, CLS 0 |
Targets were a11y and best-practices >= 95 and performance >= 85. **Missed:** landing performance 64 (LCP about 6 s, 1.3 MB of hero imagery, unchanged structure) and login 83; signup best-practices 0
is Lighthouse penalising a browser-console 500 from the local backend (`POST /api/analytics/events/`, SQLite "database is locked"), which appears at random between runs (landing scored 0 on this audit at baseline for the same reason).
Preview does not gzip, so transfer sizes are higher than on Vercel. Landing hero images are the main cost; I did not change imagery strategy beyond what the brief asked.

## 5. Bundle (gzip, `vite build`)
| Budget | Baseline | Now | Change | Verdict |
|---|---|---|---|---|
| Initial JS (index + shared `hooks` chunk) | 153.53 kB | 152.64 kB (single chunk) | -0.6% | within +10% |
| Orders lazy chunk | 7.65 kB | 7.60 kB | -0.7% | within +20% |
| Admin lazy chunk | 7.38 kB | 7.33 kB | -0.7% | within +20% |
| Vendor lazy chunk | 11.85 kB | 12.12 kB | +2.3% | within +20% |
| CSS | 13.07 kB | 13.66 kB | +4.5% | within +25% |
The entry file alone grew from 121.6 to 152.6 kB because Rollup merged the formerly shared `hooks` chunk into it; the first-load total is slightly smaller. Lint: **11 warnings**, identical to baseline (all in `src/`, none new).

## 6. Dependencies and audit
- Playwright 1.65.1 and axe-core/playwright 4.14.0 moved to `e2e/package.json` (own lockfile; the app lockfile and the Vercel install do not include them). Lighthouse and the Modern Web Guidance CLI run through `npx` only.
- `npm audit --omit=dev` (app, production tree): **0 vulnerabilities** after `react-router-dom` 7.18.5. Before the patch it reported 2 high advisories in `react-router` (SSR denial of service and a turbo-stream prototype-pollution issue; both concern server-side rendering, which this SPA does not use, but they were reported). 7.18.5 was published 2026-10-27, more than two weeks ago.
- `npm audit` (full tree): 8 findings (1 critical, 6 moderate, 1 low), all in build tooling (`vite-plugin-pwa` -> `workbox-build` -> `glob`, `cross-spawn`, `fast-uri`, `terser`); none ship to the browser and **none come from packages added in this work**. These were present at baseline. `cross-spawn` is flagged critical for Windows batch-file spawning during builds.
- `e2e` tree: `npm audit` 0.
- gitleaks (`docs/redesign/after-prod/gitleaks.json`): 48 commits scanned, no leaks.

## 7. Service worker behaviour for returning users
`src/sw.js` (unchanged) calls `skipWaiting()`, `clientsClaim()` and `cleanupOutdatedCaches()`, precaches the build manifest (hashed assets, images, fonts) and routes navigations to `/index.html` with `/api` on the denylist; there is no runtime caching of any API response.
`main.jsx` registers it with `registerSW({ immediate: true })` and reloads the page once on `controllerchange`.
Vercel serves `sw.js`, `index.html` and the manifest with `no-cache` (`vercel.json`), so the browser sees the new `sw.js` on the next visit.
What a returning user sees: the first visit after the deploy is served from the old precache (old UI); the new worker installs in the background, takes over immediately, and the page reloads itself once, so the new UI appears within a few seconds without a manual refresh.
Trap to know about: that automatic reload can interrupt someone mid-form (for example half-way through checkout) on the first visit after a deploy. Not changed. Smallest fix if wanted: skip the reload while a form has unsaved input. Needs human approval.

## 8. Known issues and anything not verified
- Backend, local only: `POST /api/analytics/events/` and occasionally other writes return 500 "database is locked" under concurrent test traffic on SQLite. Not reproducible on PostgreSQL by this evidence; it does show that a failed logout revoke is silent in the UI (the token stays valid server-side), which is existing behaviour.
- Backend (read-only, not changed): `Button variant="secondary"` was used in admin with no matching style; fixed on the frontend by adding the variant.
- Lighthouse performance targets missed on landing/login (section 4).
- Not covered by an automated UI test: vendor timer cleanup and cancelled-card removal in the vendor UI, chat masking notices, hidden-tab polling pause, ChunkErrorBoundary retry, refund attention list contents, staging banner on a real staging build (checked on the live site in Phase 5).
- Real 200% browser zoom, real phones, Samsung Internet, mobile data were not tested.
- The Paystack popup (live TEST mode) cannot be exercised locally; local runs use the mock modal.
- Test runs share one local SQLite demo database; one flaky failure per full run was seen and explained above.

## 9. Rollback plan
Code: `git revert -m 1 <merge commit>` on `staging` and push, or reset a working branch to tag `pre-redesign` (staging tip before the work, commit `80945e3`).
Vercel: Deployments list -> previous good deployment (built from `80945e3`) -> Instant Rollback / Promote.
Users: the service worker swaps back the same way (new `sw.js`, immediate takeover, one reload).
