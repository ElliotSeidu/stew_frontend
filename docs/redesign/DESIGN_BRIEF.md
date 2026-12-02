# STEW redesign: design brief (Gate 1)

The human's preference block was blank, so these are my choices and the reasoning behind them.
Changing a choice is cheap because everything is a CSS custom property in `src/index.css`.

## Who it is for
- Students on mid-range Android phones, patchy campus Wi-Fi or mobile data, many first-time users, paying real money.
- Student vendors running a kitchen from a phone, often one-handed, in a hurry.
- One admin who needs dense, scannable tables.

Tone: friendly, plain, trustworthy with money. Short sentences. Always say what happens next.

## Direction in one line
Warm cream and appetising paprika for food, deep teal for trust and money actions. Calm surfaces, big tap targets, almost no decoration.

Why not a full rebrand: the existing logo mark, favicon and PWA icons are teal. Keeping teal as the *action/trust* colour
means the installed icon, theme-color and logo still match, and I add a warm accent rather than replace the brand.

## Colour (tokens, light / dark)
Contrast measured against the surface each token is used on. Body text >= 4.5:1, large text and UI components >= 3:1.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `canvas` | `#FFFAF3` | `#12100C` | page background (warm cream; warm near-black, kind to OLED) |
| `surface` | `#FFFFFF` | `#1C1915` | cards, sheets, nav |
| `sunken` | `#F6EFE4` | `#26221C` | chips, skeletons, quiet panels |
| `line` | `#E6DCCB` | `#3A342B` | borders and dividers |
| `ink` / `ink-2` / `ink-3` | `#1F1A14` / `#4D4338` / `#6B5F52` | `#F7F1E8` / `#CBBFAE` / `#A89B88` | text: primary, secondary, tertiary (all >= 4.5:1 on canvas and surface) |
| `brand` (+`on-brand`) | `#0E7490` (white text 5.4:1) | `#22C5E0` (text `#062A32`) | primary buttons, active nav |
| `brand-strong` | `#0B5F78` | `#5DD6EC` | links and brand-coloured text |
| `accent` (+`on-accent`) | `#C2410C` (white 5.2:1) | `#FB923C` (text `#1D0D03`) | prices, tray bar, "hot" signals |
| `ok` `warn` `bad` (+`-soft`) | `#166534` `#8A4A05` `#B42318` on soft tints | lighter tints on dark soft | status |
| `focus` | `#0E7490` | `#5DD6EC` | 3 px focus ring, 2 px offset |

Status never carries meaning by colour alone: every badge has words, banners carry an icon, the stage bar has
`role="img"` with a text label, sold-out and closed are written.

## Type
Plus Jakarta Sans Variable (already self-hosted, three woff2 subsets, `font-display: swap` from fontsource). Weights used: 500, 600, 700, 800 (variable, one file per subset).
Scale (rem): 0.75 caption / 0.875 body-small / 1 body / 1.125 lead / 1.5 h2 / 1.875 h1. Inputs are 16 px on phones
(no iOS/Android zoom on focus). Prices are tabular numerals (`.num`). All sizes in rem so OS text scale and 200% zoom work.

## Space, radius, elevation, motion
- Space: Tailwind 4 px scale; page gutters 16 px; card padding 16 / 20 px; touch targets >= 44 px on coarse pointers (`pointer-coarse:` variants and `--tap`).
- Radius: `--r-sm 8`, `--r-md 14`, `--r-lg 20`, pills for buttons and chips. Cards use 16 px.
- Elevation: three levels only (`--e-1` hairline, `--e-2` raised, `--e-3` floating sheet/toast). Shadows are warm-tinted in light, deeper in dark.
- Motion: 120-200 ms, `cubic-bezier(.2,0,0,1)`, opacity and transform only. Dialog pop and skeleton pulse are wrapped in
  `prefers-reduced-motion: no-preference`; the existing global reduced-motion rule stays. No JavaScript animation.

## Imagery and icons
Keep lucide icons (strong reason to keep: already bundled and tree-shaken, no new bytes). Food photos use a fixed
`aspect-[4/3]` frame (no layout shift), `loading=lazy`, `decoding=async`. Missing photo = tinted frame + utensil icon + words.
Lists show skeleton cards of the same size as the real cards (no spinners). Long lists use `content-visibility: auto`.

## Layout patterns
- Customer: sticky top bar (logo, hall chip, theme, tray) + **bottom navigation with icon and label** on phones; same links move into the top bar from `md`. Tray summary bar floats above the bottom nav in the accent colour.
- Vendor: compact dashboard: three KPI tiles, filter chips, one card per order (code, paid badge, **"Received N min ago" chip**, items, stage progress bar, handoff form). Bottom nav on phones, top nav on desktop. Single "Order food" button stays beside the theme switch only.
- Admin: top nav with all tabs; tables collapse to cards below `md` (done per tab in the admin slice).
- Every page: skip link, one `<main id="main">`, one `<h1>`, document title per route.

## Components (variants and states)
| Component | Variants | States designed |
|---|---|---|
| Button | primary, accent, soft, outline, ghost, danger; md / sm / lg | hover, active, focus-visible, disabled, loading (disabled while pending, spinner stays) |
| Field + Input/Select/Textarea | text, password (44 px show/hide toggle, keyboard reachable), tel, numeric | default, focus, invalid (`aria-invalid` + `aria-describedby` to hint and alert), disabled |
| Checkbox / switch | native checkbox with `accent-color`; switch with 44 px hit area | on, off, disabled |
| Card | default, warn/ok/bad tinted | static, interactive |
| Badge | brand, ok, warn, bad, mute | always text |
| Tabs / chips | `aria-pressed` buttons | selected, unselected, overflow scroll |
| Modal | native `<dialog>` + `showModal()`: bottom sheet on phones, centred card on tablet+ | open, Esc, backdrop click, focus return (all native) |
| Toast | polite live region, 5 s, tone prefix for errors | ok, bad |
| Banner | warn, bad, ok, brand, each with icon | static |
| Skeleton | meal card, order card, vendor card | pulse (off for reduced motion) |
| Empty / Error state | icon + title + next step; error has `role="alert"` and Retry | - |
| Order status timeline | segmented bar with text label and step count | per stage |
| Price + fee summary | `Price` (tabular, GHS), summary rows | - |
| Age chip | "Received N min ago" with clock icon | single shared ticker (unchanged logic) |

## Copy rules
Short sentences, plain English, no jargon ("tray" stays: it is the product's word). Errors say what went wrong and what
to do next ("Could not load dishes. Check your connection and try again."). Money is always `GH¢ 12.00` via `money()`; never "GHC" or bare numbers. Legal and privacy wording is not touched.

## Platform guidance applied (Modern Web Guidance CLI 1.0.1, Baseline "widely available")
`dialog` (native modal, no role/aria-modal, scroll containment CSS), `dark-mode`/`dark-mode-toggle` (colour-scheme and
theme-color meta; see LEGACY_SCAN), `responsive-design` (rem, dynamic viewport units `dvh`, intrinsic grids),
`motion` (reduced-motion), `forms` + `autofill-sign-in/up-form` (autocomplete/inputmode; auth slice),
`accessible-error-announcement` (alert live regions), `persistent-toast-notifications` (status live region),
`optimize-image-priority` (lazy + dimensions; LCP image priority on landing slice). Anything newer than
widely available is used only with a fallback; so far nothing newer is used (`pointer-coarse:` and `content-visibility` degrade silently).

## What is in Gate 1
Tokens + themes, primitives (Button, Field, Input, Select, Textarea, Badge, Card, Chip, Skeleton, Modal as native dialog, Banner,
Switch, Qty, Toast), CustomerLayout and DashLayout navigation, skip link, route titles, and two finished screens:
**customer Discover** (with the new meal card) and **vendor Orders** (dashboard), both wired to the real local backend.

## Contrast evidence
Computed with the WCAG 2.x relative-luminance formula for every text/background pair above (16 pairs x 2 themes).
Lowest body-text ratio: **4.99:1** (accent on cream canvas, light). Highest-risk pairs: `ink-3` on `sunken` 5.43:1 (light), `onaccent/accent` 5.18:1 (light),
`onbrand/brand` 5.36:1 (light). Dark theme minimum 5.81:1. All pass AA (4.5:1). Final per-route automated checks run through axe-core in `e2e/screens.spec.js`.
