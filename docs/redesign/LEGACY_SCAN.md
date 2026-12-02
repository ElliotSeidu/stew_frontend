# Legacy scan (Modern Web Guidance CLI 1.0.1)

Command: `npx modern-web-guidance@1.0.1 legacy-scan src` (raw output: `docs/redesign/baseline/legacy-scan-raw.txt`).
Target: Baseline "widely available" (CLI default). The interactive `install` wizard was not run; no agent configuration was changed;
the CLI is not in `package.json`. The scan is deterministic and covers about 20% of the guidance corpus, so it is a floor, not a full audit.
The rest of the guidance was applied by topic search (`docs/redesign/baseline/mwg-search.txt`, guide ids in `REDESIGN_LOG.md`).

Before: **5 findings in 2 guides** (1 in `dark-mode-toggle`, 4 in `js`).

| # | Finding | File | Guide id | Real? | Decision |
|---|---|---|---|---|---|
| 1 | Theme toggle persists in localStorage and flips `.dark` but never updates `<meta name="color-scheme">` | `src/context/Providers.jsx:24` | `dark-mode-toggle` | Yes: form controls and scrollbars stayed light under a forced dark theme | **Adopted.** `color-scheme` meta added to `index.html` (`light dark`) and kept in sync with the chosen mode; `color-scheme` also set in the CSS tokens for `:root` / `.dark`. |
| 2 | `[...raw].sort(` copy-then-sort | `src/pages/admin/Admin.jsx:598` | `js` | Yes, pattern exists | **Not adopted.** `toSorted()` is Baseline-widely-available but gives no user-visible benefit here, and the audience has old Android WebViews. Revisit if the admin slice touches this code. |
| 3-5 | `[...r].sort(...)` for price low/high/rating | `src/pages/customer/Discover.jsx:69-71` | `js` | Yes | **Not adopted**, same reason. |

After (as of Gate 1): 4 findings remain by decision, 1 resolved. Final before/after counts are recorded in `REDESIGN_REPORT.md` after the full re-scan.

## Other platform fixes made from guidance (not flagged by the scanner)
| Area | Change | Guide id |
|---|---|---|
| Modals | custom `role=dialog` div with hand-written focus/Esc/scroll lock replaced by native `<dialog>` + `showModal()`; scroll containment CSS from the guide | `dialog`, `prevent-page-scroll-under-modal-dialog` |
| Forms | label no longer wraps hint/error; `htmlFor`, `aria-describedby`, `role=alert` | `forms`, `accessible-error-announcement` |
| Toasts | persistent `role=status` live region | `persistent-toast-notifications` |
| Motion | animations only inside `prefers-reduced-motion: no-preference` | `motion` |
| Layout | `dvh`-based sheet height, rem units, safe-area insets on bottom nav | `responsive-design` |
| Images | already lazy and async; fixed aspect frames (no CLS) | `optimize-image-priority` |
