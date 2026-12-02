# Merge log

## Result: MERGED into staging and live. No rollback.

| Item | Value |
|---|---|
| Merge commit on `staging` | `21ed051` "Merge frontend redesign (redesign-rc1)" (`--no-ff` of `feature/redesign-merge`, clean, staging had no commits the branch lacked) |
| Tag | `staging-redesign-live` (annotated, pushed) |
| Staging tip before merge (frontend) | `80945e36c290cc8a391688ce20e34d10f41e7807` |
| Backend staging tip | `060d12c0631bd4fa6056d4aff1cf77696bed77a0` = origin/staging; Render `stew_backend` latest deploy `060d12c` shown as Deployed; `GET /api/health/` 200. No backend change needed. |
| Pushed to origin | 15:10:35 UTC, 2 Dec 2026 |
| Vercel production deployment | "Merge frontend redesign (redesign-rc1)", Production, branch staging, commit `21ed051`, status **Ready** (build 10 s), seen in the Deployments list |
| Previous good deployment (rollback target) | `80945e3` "fix(csp): externalize theme-init.js..." Ready |
| Route taken for hygiene | `feature/redesign-merge` (squash, no PNGs); full branch + screenshots on `feature/redesign`; tags `redesign-rc1`, `pre-redesign`, `pre-redesign-baseline` |

## Gates before the merge
1 parity/journeys pass; 2 hygiene (merge-branch route); 3 gitleaks clean, nothing sensitive tracked; 4 `npm ci`, lint 11 warnings (= baseline), staging-style build, build fails without `VITE_API_URL`, `vercel.json` unchanged; 5 service worker reviewed (REDESIGN_REPORT section 7); 6 Render deploy `060d12c` Deployed and health 200; 7 tips recorded above.
Preview builds of feature branches fail on Vercel in about 5 s at `npm run build` (expected; the Preview scope is not configured with `VITE_API_URL`, which the build guard requires; cause inferred from the guard, not read from settings).

## Re-run on the merged tree before pushing
`npm ci`, `npm audit --omit=dev` 0, lint 11, staging-style build (no .map, no sk_, API URL present once, no local ports), build fails with empty `VITE_API_URL`, gitleaks no leaks, journeys J1-J11 + polling + extras on the production build at 375 and 1280: **42 passed, 0 failed** (`docs/redesign/merged-run/run.txt`, not committed).

## Live checks (https://stewfrontend.vercel.app, evidence in `docs/redesign/live/`)
| Check | Result |
|---|---|
| New bundle served | `index-Bzpj5FpW.js` -> `index-USSvA92R.js`, visible 18 s after the push |
| Headers on `/`, `sw.js`, manifest, bundle | X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, `X-Robots-Tag: noindex, nofollow`, CSP-Report-Only present (`headers-*.txt`) |
| Caching | `sw.js` and manifest `no-cache`; `index.html` `public, max-age=0, must-revalidate` (identical to the previous deploy); `/assets/*` `max-age=31536000, immutable` |
| Source maps | none shipped; `/assets/*.map` returns 403, not content |
| TEST ENVIRONMENT banner + noindex meta | banner present on landing, login, signup in Chromium and Firefox; noindex meta present |
| Bundle contents | Render API URL once, a `pk_test_` key, no `sk_`, no local ports |
| Service worker | `sw.js` hash changed (`fc7a36126da79c62` -> `926006e41b40fbbb`); registered on a fresh context; Cache Storage holds 31 build files and **0** `/api` URLs. Returning users: old UI first, then automatic takeover and one reload |
| Manifest | `theme_color` `#0E7490` |
| Auth error path from the live origin | wrong credentials with a made-up address: API reachable, CORS fine, UI shows "Incorrect email or password" (Chromium light/dark x 375/1280, Firefox, WebKit) |
| Console / network | only the expected `400 POST /api/auth/login/`; no CSP violations; WebKit prints a "report-only without report-to" notice (existing header, `vercel.json` unchanged) |
| Cross-browser at 375 | Chromium, Firefox, WebKit load landing, login, signup; no horizontal overflow |

## NOT verified live (needs human)
`.staging-test-accounts.env` does not exist, so none of these ran on the live site: customer, vendor and admin logins; browse, cart, review step and Paystack TEST popup payment; vendor seeing a paid order with "Received N min ago"; one cancellation with refund message; admin Conversations and Security; single "Order food" button; no phone/email of the other party; logout and replayed-token 401. They passed locally against the same code (REDESIGN_REPORT section 2).
Manual steps: log in as each role at 375 and 1280, place a Paystack TEST order with a documented test card, confirm the vendor sees it, cancel once before prep and check the refund message and that the vendor card disappears, open Admin > Conversations and pick a reason, and log out.
The rollback conditions that depend on those flows (login fails, cannot pay, vendor cannot see a paid order, admin does not open) could not be evaluated automatically. Rollback if any fails: Vercel > Deployments > `80945e3` > Instant Rollback, then `git revert -m 1 21ed051` on staging and push.
