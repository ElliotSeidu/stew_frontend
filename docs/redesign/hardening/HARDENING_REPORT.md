# Pre-release hardening pass (2 Dec 2026)

Branches (nothing pushed, nothing merged, nothing deployed):
- frontend `hardening/pre-release` (from staging `21ed051`)
- backend `hardening/pre-release` (from staging `060d12c`)
Local run: backend on SQLite with `DEBUG=True`, `PAYSTACK_ALLOW_MOCK=True`, empty Paystack/Brevo keys; frontend production build served by `vite preview`.

## Phase 1: baseline
| Check | Frontend | Backend |
|---|---|---|
| Tests | 43 Playwright tests pass (journeys J1-J11, polling, keyboard, offline, reduced motion, Slow 3G, Conversations reason, Order food, storage) | `manage.py test`: 190 pass, 4 skipped (baseline); 193 pass, 4 skipped after fixes |
| Lint | oxlint 11 warnings (baseline = 11) | ruff 159 findings: 67 unsorted imports, 37 mutable class defaults, 15 nested `with`, 13 blind `except`, rest minor; mostly style and test files; not mass-fixed |
| Static security | no `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `src` | bandit: 0 high, 0 medium, 4 low (try/except/pass) |
| Production build | passes; fails without `VITE_API_URL` | n/a (Django) |
| Dependency audit | `npm audit --omit=dev`: 0. Full tree: 6 (1 critical, 5 moderate), all build tooling | `pip-audit -r requirements.txt`: no known vulnerabilities |
| Secrets in git history | gitleaks: no leaks (frontend, 48+ commits) | gitleaks: 4 hits, all false positives (migration names `('api', '0004_ratelimitbucket')` etc., already documented in docs/BRANCH_MAP.md) |

## Phase 2: runtime (real Chrome via Playwright, plus Firefox/WebKit smoke earlier)
- Console: 0 errors/unhandled warnings in every journey except `500 POST /api/analytics/events/` and occasional other writes caused by SQLite "database is locked" under concurrent test traffic (local only). Zero CSP console messages.
- Network: no CORS errors; wrong-credential logins return 400 with a consistent JSON error body; public endpoints return no PII (vendor and meal payloads contain no phone/email); unauthenticated `/orders/` returns 401; unsigned webhook returns 400.
- Polling: customer orders 9 requests/25 s, vendor dashboard 5+5 per 25 s (unchanged).
- Application tab: auth is a bearer JWT kept in `localStorage` (`stew.token`), not a cookie, so HttpOnly/Secure/SameSite do not apply to it; Django's own cookies are HttpOnly/SameSite=Lax and Secure outside DEBUG. The cached user (`stew.me`) held the student reference ID and payout MoMo number: **fixed** (below). Service worker caches build files only, 0 `/api` URLs (live check).

## Phase 3: audit findings
| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium (defence in depth) | DRF had no default permission class, so a future view that forgot `@permission_classes` would be public | **Fixed**: default `IsAuthenticated`; new test hits every non-public route anonymously (GET and POST) and requires 401/403; allowlist of 17 public routes is explicit |
| 2 | Low | Student reference ID and payout MoMo number persisted in `localStorage` | **Fixed**: dropped from storage, kept in memory, refreshed from `/auth/me/`; test added |
| 3 | Low | Refund update email failure swallowed silently | **Fixed**: logged without PII |
| 4 | Low | Unused/shadowed imports in tests | **Fixed** |
| 5 | Low (build tooling) | `fast-uri`, `serialize-javascript` advisories | **Fixed** via `overrides` to versions older than two weeks (3.1.9, 7.1.4) |
| 6 | Critical per npm (build tooling only) | `cross-spawn` 7.0.6: command injection **on Windows** when spawning batch files; reaches us through `vite-plugin-pwa` -> `workbox-build` -> `glob` -> `foreground-child`. It is a build-time tool, never shipped, and Vercel builds on Linux. | **Open, needs your decision**: the patched release (7.1.x) is 4 days old, so applying it would break the two-week rule I have used for dependencies |
| 7 | Moderate (build tooling) | `terser` <=5.51.2 (fix 5.51.3, 12 days old), `glob`/`minimatch` (fix needs a major bump, `--force`) | **Open**, same reasoning; not shipped to browsers |
| 8 | Info | Public auth token model: bearer JWT in `localStorage` is readable by any XSS. Mitigations present: no HTML injection sinks, user text rendered as text, CSP in report-only mode | **Not changed**. Recommendation: after a week of clean CSP reports, switch `Content-Security-Policy-Report-Only` to enforcing in `vercel.json` (needs a Paystack allowlist review) |
| 9 | Info | No composite DB index on orders (vendor/payment status/created) for the 6 s vendor poll | **Not changed** (needs a migration on the production database; fine at campus scale). Recommend adding `Index(fields=['vendor','payment_status'])` before wide launch |
| 10 | Info | A failed `/auth/logout/` leaves the token valid server-side while the client has already cleared storage (silent) | **Not changed**; observed once locally when SQLite locked |
| 11 | Info | Routes reviewed: all 59 routed views declare a permission class (ast scan); admin routes use `IsAdminUser`; object-level checks and rate limits present on state-changing routes; 5,000+ lines of existing IDOR/security tests | verified by scan, not re-derived |
| 12 | Info | Backend `ruff` style debt (159) | **Not changed** (no behavioural risk) |
| 13 | Info | Frontend/backend contract: every frontend API path maps to a backend route; backend routes unused by the UI are health, webhook, diagnostics and reviews (reviews is called through a template string) | verified by script |

Not checked: real production data, production environment variables (not opened), Render logs, mobile networks, penetration-style testing beyond the existing suite.

## Phase 4: re-verification after fixes
Backend `manage.py test`: 193 pass. Frontend: 43 Playwright tests pass on a production build; lint 11; staging-style build passes.
