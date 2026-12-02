# STEW frontend inventory (staging tip `80945e3`, tag `pre-redesign`)

Source: `src/` read on branch `feature/redesign` before any UI change. Route list is from `src/App.jsx`; hooks and
behaviours were found with grep and by reading the files named. Screenshots of every route and key state are in
`docs/redesign/before/` (names `<route>.<viewport>.<theme>.png`, viewports `mobile` = 375x812, `desktop` = 1280x800).

## Stack
React 19, react-router-dom 7, react-hook-form, Tailwind v4 (`@tailwindcss/vite`), lucide-react, self-hosted
`@fontsource-variable/plus-jakarta-sans`, Vite 8 + `vite-plugin-pwa` (injectManifest, `src/sw.js`). Lint: `oxlint`.
No tests existed in the frontend repo (only `src/lib/receivedAgo.test.mjs`). `vercel.json` carries headers, SPA rewrite,
CSP-Report-Only, cache rules (unchanged by this work).

## Routes

| Path | Component | Layout | Guard | Lazy chunk |
|---|---|---|---|---|
| `/` | `Root` -> `Landing` (standalone PWA: redirects by role) | none | public | no |
| `/landing` | `Landing` | none | public | no |
| `/legal/:slug?`, `/app/legal/:slug?` | `Legal` | none | public | no |
| `/app/login` `/app/signup` `/app/verify` `/app/forgot` `/app/reset` | `Login` `Signup` `Verify` `ForgotPassword` `ResetPassword` | `AuthLayout` | public | no |
| `/app` | `Home` | `CustomerLayout` | `Protected roles=[customer]` | no |
| `/app/discover` | `Discover` | CustomerLayout | customer | no |
| `/app/vendors/:id` | `VendorPage` | CustomerLayout | customer | no |
| `/app/cart` `/app/checkout` | `Cart` `Checkout` | CustomerLayout | customer | no |
| `/app/orders` `/app/orders/:id` `/app/orders/:id/pay` `/app/orders/:id/review` | `Orders` `OrderDetail` `PayOrder` `Review` | CustomerLayout | customer | **yes** (`Orders` chunk) |
| `/app/favorites` `/app/account` | `Favorites` `Account` | CustomerLayout | customer | no |
| `/app/support` `/app/support/new` | `Support` `NewCase` | CustomerLayout | customer | no |
| `/app/vendor/apply` | `Apply` | `VendorApplyLayout` (in App.jsx) | any signed-in user | **yes** (`Vendor` chunk) |
| `/app/vendor` `/menu` `/kitchen` `/earnings` `/settings` | `VDashboard` `VMenu` `VKitchen` `VEarnings` `VSettings` | `DashLayout kind=vendor` | `Protected roles=[vendor]` | **yes** |
| `/app/admin` + `vendors orders disputes moderation compliance payouts audit conversations security users` | `AOverview AVendors AOrders ADisputes AModeration ACompliance APayouts AAudit AConversations ASecurity AUsers` | `DashLayout kind=admin` | `Protected roles=[admin]` | **yes** (`Admin` chunk) |
| `*` | `NotFound` | none | public | no |

Cross-cutting in `App.jsx`: `StagingBanner` (`data-testid="staging-banner"`, only when `VITE_APP_ENV=staging`),
`RouteTracker` (`track("page_view")`), `ChunkErrorBoundary` (keyed by pathname, Retry button), `RouteFallback`.

## Shared components
`components/ui.jsx`: Logo, Button, Field, Input (+password toggle), PasswordInput, Select, Textarea, Badge, Verified, Card,
Skeleton, Price, Chip, EmptyState, ErrorState, Stars, Stepper, Qty, Switch, Modal, ThemeToggle, ConfirmDialog, Food,
KitchenLogo, TruncationNotice.
`components/cards.jsx`: MealDetailModal, MealCard, VendorCard, MealCardSkeleton, VendorCardSkeleton, OrderCardSkeleton, `useTray`.
`components/Site.jsx`: SiteHeader, SiteFooter (landing/legal). `components/guards.jsx`: `Protected`.
`context/Providers.jsx`: Theme, Toast, Auth (token + 401 handler `stew:unauthorized`), Cart, Favs.
`lib/`: api (real + mock), hooks (`usePagedList`, `useAsync`, `useOnline`, `useInstall`, `useScrollTop`), payments (Paystack,
mock modal `data-testid="mock-paystack-modal"`), receivedAgo, analytics (no PII), push, upload, images, utils.

## Hooks that tests or behaviour depend on (must survive the redesign)
`data-testid`: `staging-banner`, `mock-paystack-modal`, `mock-pay-confirm`, `mock-pay-close`, `awaiting-payment-card`,
`vendor-pending-banner` (two places). Accessible names used by the new Playwright suite: `Review & confirm`,
`Pay now with Paystack`, `Cancel order`, `Yes, cancel`, `Open my kitchen`, `Add dish`, `Kitchen open` (switch),
`Log out`, `Dismiss` (disputes), form field names `password`/`confirm` (react-hook-form `name`), the labels listed in
`e2e/journeys.spec.js`.
Behaviour hooks: polling `setInterval` with `document.visibilityState` guard (customer Orders 6 s, vendor dashboard 6 s,
vendor menu/earnings), vendor "Received N min ago" via `formatReceivedAgo` and one shared 30 s ticker (`nowTick`),
`localStorage` keys `stew.token`, `stew.me`, `stew.cart`, `stew.theme`, `stew.favs`, `stew.recent`.

## States per screen and role
Legend: L loading, E empty, R error with retry, P populated.

| Area | Anonymous | Customer | Vendor | Both-account | Admin |
|---|---|---|---|---|---|
| Landing, Legal, 404 | P | P (landing reachable) | P | P | P |
| Auth screens | P + field/server errors, "waking server" (4 s) state, resend countdown | redirected into app | same | same | same |
| Home, Discover | redirect to login | L (skeleton), E (no match), R, P | not allowed (redirect) | allowed as customer | not allowed |
| VendorPage | redirect | L, R, P (open/closed kitchen) | - | P | - |
| Cart, Checkout | redirect | E (empty tray), P, review step, pending-order, payment stages, root error | - | P | - |
| Orders list/detail/pay/review | redirect | L (skeleton), E, R, P; awaiting-payment (Pay + Cancel), paid, refund pending/refunded, ready+handoff code, collected, cancelled | - | P | - |
| Favorites, Account, Support | redirect | E, P | - | P (account shows kitchen link) | - |
| Vendor apply | redirect | P (customer can apply) | P | P | - |
| Vendor dashboard/menu/kitchen/earnings/settings | redirect | redirect | L, E, P, pending-approval banner with disabled controls, cancelled/refund states | P | not allowed |
| Admin tabs | redirect | redirect | redirect | redirect | L, E, R, P per tab; Conversations needs a reason first; disputes resolve double-click guard |

## Security and platform behaviours to preserve (checked in `e2e/journeys.spec.js` where marked)
Token storage + logout clearing `stew.*` + server revoke (J2); mid-session 401 handler (J10); pay-first: vendors see only paid
orders (J4, J5); review step with confirmation checkbox (J4); cancel + refund text (J5, J6); handoff code customer-only (J7);
dispute resolve guard (J8); admin Conversations/Security (J9); XSS strings inert (J11); no `dangerouslySetInnerHTML`/`innerHTML`/`eval`
anywhere in `src/` (grep clean at baseline). Build fails without `VITE_API_URL` (`vite.config.js` plugin); mock mode only when
`!import.meta.env.PROD`; service worker only precaches build assets and has an `/api` navigation denylist, with no runtime API caching (`src/sw.js`).

## Pre-existing findings recorded at baseline (not caused by the redesign)
- Every route shares one `<title>`; no skip link; hint and error text lived inside the `<label>`, so field accessible names were long.
- Password show/hide button had `tabIndex=-1` and a sub-44 px target.
- Modals were a custom `role="dialog"` div, not native `<dialog>`; vendor "Decline" uses `window.confirm`.
- `MealCard` was a clickable `<article>` with no keyboard route to the dish detail.
- Global `scrollbar-width: none !important` hid scroll bars everywhere.
- `npm audit` (full tree) reports 2 high / moderate issues in build-time tooling only (`vite-plugin-pwa` -> `workbox-build` -> `glob`, `cross-spawn`, `fast-uri`); none ship to the browser.
- Resolved vendor/customer demo seed data comes from `manage.py seed_data --demo` (backend); no backend change was needed.
