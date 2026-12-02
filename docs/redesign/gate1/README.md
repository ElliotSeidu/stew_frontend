# Gate 1: before / after of the two sample screens

Screens: customer **Discover** (`c-discover`) and vendor **Orders** (`v-dashboard`), both on the real local backend.
`before-*.png` come from the unchanged staging code (`docs/redesign/before/`), `after-*.png` from this branch (Vite dev server, same backend, same data).
Viewports: `mobile` = 375x812, `desktop` = 1280x800. Themes: light and dark. `*.viewport.png` is the first screen only; the others are full page.

## Evidence
| Check | Result | Proof |
|---|---|---|
| axe-core (WCAG 2.2 A/AA tags) on the 8 after-shots | 0 violations | `axe-*.json` |
| axe on the same 8 before-shots | vendor orders: 1 serious (colour contrast) in light mode at both sizes; Discover: 0 | `docs/redesign/before/sweep/*-c-discover.json`, `*-v-dashboard.json` |
| Behaviour parity journeys J1-J11 (mobile, dev server) | 17/17 pass | `e2e/journeys.spec.js` run on `localhost:5173` (this session) |
| Same journeys on unchanged build | all pass (34/34 on mobile+desktop at baseline; one later re-run on baseline passed after a rate-limit reset fix in the test helper) | `docs/redesign/baseline/journeys-run.txt` |
| CSP violations in console | 0 | `axe-*.json` (`csp: []`) |
| Console errors | only `POST /api/analytics/events/` 500 on 2 shots, caused by local SQLite `database is locked` (backend log); the same 500 appears in 10 baseline shots | backend log, `docs/redesign/before/sweep` |
| `npm run lint` | 11 warnings, identical to baseline (all in `src`, none new) | `docs/redesign/baseline/lint.txt` |
| `npm run build` | passes; fails without `VITE_API_URL` (`[STEW BUILD ERROR]`) | this session |

## Bundle (gzip, `npm run build`)
| Asset | Baseline | Now | Change |
|---|---|---|---|
| `index` JS (entry file) | 121.61 kB | 152.33 kB | +25% as a file, because the previously shared `hooks` chunk (31.92 kB) now merges into it |
| entry + `hooks` (what the page loads first, `modulepreload` in baseline `index.html`) | 153.53 kB | 152.33 kB | **-0.8%** |
| CSS | 13.07 kB | 13.45 kB | +2.9% |
| Orders / Admin / Vendor lazy chunks | 7.65 / 7.38 / 11.85 kB | 7.60 / 7.29 / 12.08 kB | -0.7% / -1.2% / +1.9% |
The "main entry <= baseline +10%" budget is met on first-load JavaScript; I flag the file-level number so it is not hidden.

## What changed visually (and why)
- Warm cream canvas, deep teal actions, paprika prices and tray bar (see DESIGN_BRIEF.md).
- Bottom navigation now has icon + label and sits flush at the bottom (it was a floating icon-only pill).
- Meal card: whole card still opens the dish, but the title is now a real button, the favourite button has a 44 px target, price is the accent colour, "Only N left" / "Sold out" are written.
- Vendor orders: "Received N min ago" is a chip, a six-segment progress bar shows the stage (with a text label for screen readers), skeleton cards replace the "Loading..." box, KPI tiles no longer truncate.
- Native `<dialog>` modals everywhere `Modal` is used (cancel order, etc.), skip link, route titles, status toasts.

## Not yet verified for Gate 1
- Production-build screenshots (these use the dev server). Lighthouse "after" runs happen in Phase 4.
- The native-dialog Modal was exercised by the cancel journeys (J5/J6) only; keyboard/focus-return checks are Phase 3.
- Other screens inherit the new tokens and primitives but have not been restyled or reviewed yet.
