# Merge log

## Pre-merge gate status (2026-12-02): STOPPED before merging into staging

| Gate | Result | Evidence |
|---|---|---|
| 1 Parity / journeys on production build | pass (49/50 first run, flake explained, J2 3/3 on rerun) | REDESIGN_REPORT.md section 2-3 |
| 2 Repo hygiene | route taken: **feature/redesign-merge** (screenshots ~93 MB on the full branch; the merge branch is a squash with no PNGs). `.gitignore` covers test output | `git log feature/redesign-merge` |
| 3 Nothing sensitive tracked | pass: gitleaks 48 commits, no leaks; no `.env*`/accounts files tracked; dist has no sk_, no .map, API URL exact; `localhost` appears once as react-router's internal base URL constant | `after-prod/gitleaks.json`, REDESIGN_REPORT |
| 4 Production-style build | pass: `npm ci`, lint 11 warnings (= baseline), build ok, fails without `VITE_API_URL`, `vercel.json` byte-identical to staging | `after-prod/build-staging-style.txt` |
| 5 Service worker | reviewed, no code change; returning users update automatically with one reload (trap: reload can interrupt a form) | REDESIGN_REPORT section 7 |
| 6 Backend compatibility | **partial**: `GET https://stew-backend.onrender.com/api/health/` -> 200; backend staging tip `060d12c0631bd4fa6056d4aff1cf77696bed77a0` = origin/staging. **Render Deploys page not checked**: Claude in Chrome was not connected | this session |
| 7 Staging tips recorded | below | |

Frontend staging tip: `80945e36c290cc8a391688ce20e34d10f41e7807` (origin/staging equals local staging)
Backend staging tip: `060d12c0631bd4fa6056d4aff1cf77696bed77a0`

## Why the merge was not done
1. The read-only Render Deploys check (gate 6) could not be performed.
2. The Vercel Deployments page could not be watched and "Instant Rollback" could not be used (no browser connection); only the slower git-revert rollback was available.
3. `.staging-test-accounts.env` does not exist in either repo, so the live functional smoke test could not run.
Pushed (backup only): branch `feature/redesign`, tags `redesign-rc1`, `pre-redesign`, `pre-redesign-baseline`, branch `feature/redesign-merge`. Staging and main are untouched.
