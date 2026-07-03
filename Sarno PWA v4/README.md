# Sarno — family childcare PWA

A private childcare-scheduling app for one family, ported **1:1** from the
`Sarno_9_reminder_scoping.html` prototype into an installable Vite + React PWA.

## How the 1:1 guarantee works

This port was built to be provably complete, not hand-ported from memory:

- **`src/logic.js`** — the prototype's entire 341-method logic class, **verbatim**.
  The only changes: the runtime base class was swapped for a 15-line reactive
  `Store` with identical `setState` semantics, the three inline image data-URI
  constants became bundled imports, and the viewport-height bootstrap moved to
  `index.html`. Every privacy rule, scheduling calculation, and workflow is the
  prototype's own code.
- **`src/AppView.jsx`** — GENERATED from the prototype markup by
  `tools/proto/convert.py`. Every element, inline style, `{{ binding }}`,
  conditional, and loop was converted mechanically, never retyped.
- **`tools/verify.py`** (`npm run verify`) — diffs the build against the
  prototype source: all 646 unique bindings, all 198 event handlers, an exact
  element census (269 conditionals, 58 loops), and all 341 methods. Run it
  after ANY edit to `logic.js` or `AppView.jsx`.
- **`tools/smoke.mjs`** (`npm run smoke`) — renders the real app under jsdom
  and walks every tab, all 15 sheets, Grandma Mode, View-As for all five users,
  the admin/sitter privacy gates, and full workflows (reminder recipient-confirm,
  supply flag → restock, log hours → approve → mark paid, notes, ICS export).

Fonts (Nunito, Hanken Grotesk, Phosphor + Phosphor-Fill) and all portrait
images were extracted from the prototype bundle and are self-hosted, so the
app is pixel-identical to the prototype and fully offline-capable.

## Post-1:1 changes (iPhone PWA phase)

The 1:1 port is the baseline; these were added on top for real-device use:

- **Mock iPhone chrome removed.** The fake "9:41" status bar and wifi/battery
  icons are gone everywhere. On device, a `.fh-sbspacer` sized to
  `env(safe-area-inset-top)` keeps content clear of the real status bar; the
  desktop phone-frame preview keeps a fixed 30px spacer.
- **Swipe-to-dismiss sheets** (`src/touch.js`). Every bottom sheet (the grab-bar
  panels) drags with your finger once its content is scrolled to the top and
  dismisses past 110px or on a flick; the notifications drawer dismisses with a
  swipe **up** (it drops from the top). Dismissal fires each sheet's existing
  scrim-close handler, so no per-sheet logic was duplicated.
- **Native touch feel:** press-state feedback on every tappable (`.fh-tap`),
  `touch-action: manipulation`, momentum scrolling, long-press callout and
  image-drag disabled, overscroll contained.
- **Event invites on Home.** Creating an event now stamps its creator; everyone
  invited (named people, or the whole family for family events) gets a
  confirm/decline card on their Home screen — same pattern as the date-night
  request — plus an entry in the notifications bell. Responses are per-person
  (`inviteResp`).
- **Live-app data.** All demo dates/times/events/schedules moved out of the app
  logic into `src/seed.js` — a mock database snapshot with relative dates so the
  demo stays current. State changes persist to `localStorage` across launches
  like a live app; **Settings → Reset demo data** restores the snapshot. The
  clock ticks every minute (and on foreground) so time-aware UI stays truthful
  while the app is open.

## Branding & release polish

- **App icon** and **iOS splash screens** come from the family's own art
  (`public/icon-*.png`, `public/apple-touch-icon.png`, `public/splash/` — 11
  device sizes wired via `apple-touch-startup-image` tags in `index.html`).
  Splash images are excluded from the service-worker precache; iOS fetches and
  caches them natively at install.
- **Update prompt.** The service worker now runs in prompt mode: when a new
  build is deployed, an on-brand "Update ready · Tap to refresh" pill appears
  above the nav; tapping it swaps in the new version immediately. No more stale
  home-screen installs.
- **Date night** is data-driven: the seed carries `dateNightIso`, computed as
  the Friday of next week (currently Fri Jul 10). Confirming creates the
  calendar event on that date, stamped with Yola as creator and Marc auto-RSVP'd
  so he isn't re-asked by the invite card.
- **Creator-side RSVP visibility.** In the calendar day-detail sheet, the
  person who created an event sees a chip row of responses under it — green
  check (going), red x (declined), dashed circle (no reply yet). Only the
  creator sees this list.

## Field-test fixes (round 1)

- **Scroll freeze on My Page** — removed deprecated `-webkit-overflow-scrolling:
  touch` (a known iOS bug that froze scrollers after rubber-banding at the
  bottom).
- **Press-and-hold "ghosting"** — CSS `:active` applies to ancestors, so the
  press-feedback class on scrims/sheet bodies dimmed entire overlays. Feedback
  is now JS-driven (`.fh-pressed` on the nearest real tappable only), and
  scrims/`stop` handlers are never tappable.
- **Portrait lock** — `screen.orientation.lock` where supported, plus a
  full-screen "rotate back" overlay on landscape touch devices (iOS ignores
  the manifest orientation field).
- **Person sheet rework** — the Note option is gone (notes live only in the +
  composer, about the kids; the old path wrote to the family log, not the
  recipient's bell). Supply requests now show quick-select chips (Diapers,
  Wipes, Spare clothes, Sunscreen + customs); selections compose the request
  text, with optional free text appended.
- **Swipe-left-to-delete notifications** — bell rows and My Page "For You" rows
  slide left past 90px (or a flick) to dismiss, revealing a red trash backdrop.
  Dismissals are per-person (`dismissed`), persisted, and never affect what
  other people see.
- **Grandma mode parity** — invite cards render there exactly like Home; a bell
  button (with unread dot) sits beside the +; and all sheets were raised above
  the grandma overlay (z-1600 > 1500), which is why the + "didn't work": it
  was opening sheets underneath.
- **Notes** — admins can edit *and delete* any note in the notes log and in
  grandma mode's Notes tab (sitters still edit only their own, no delete).

## Calendar visual pass (round 2)

- Header raised to match Home (18px -> 8px top padding) and the subtitle's
  stray leading dot fixed by finally defining `settingsMeName`.
- Weekly/Month toggle ~15% shorter; month arrows and title row tightened.
- The two-line legend collapsed to one centered line: sitter color dots, a
  divider, then a split-cell glyph (purple|gold) flanked by Arianna / Lilah —
  the glyph itself explains left/right. Work-hours mode gets the same
  treatment in Marc/Yola colors.
- "Show work schedule" moved to the bottom of the month view, below the day
  detail.
- **Today's detail auto-opens** whenever the Calendar tab is opened (with a
  TODAY pill and today's cell ringed in brand orange instead of black).
- Agenda rows (weekly view AND Home's "Today's handoffs") upgraded together:
  hairline borders, soft shadows, and time chips in soft pills.
- Bottom nav dropped from an 80px bar to a standard 58px (+ home-indicator
  inset), so the icons sit low like a native tab bar.

## Faithful quirks (intentionally preserved)

- `settingsMeName` is bound in the Calendar/Settings markup but was never
  defined in the prototype's vals — it rendered blank there and renders blank
  here. Fix it in a later pass if desired (add it near `settingsMeRole` in
  `renderVals`).
- The logged-out screen still says "FamilyHub" (the app's old name) — that's
  the prototype's own copy.
- Payments is an **admin-only 5th tab** in this prototype rev (sitters have no
  Payments nav button) — this answers one of the open questions in the build doc.
- State is in-memory only, exactly like the prototype (persistence arrives with
  the Supabase step). **View-As remains a permanent testing tool.**

## On-device native feel

- On phones the mockup "9:41" status bar is hidden and its spacer becomes the
  real `env(safe-area-inset-top)`; bottom sheets and the nav pick up
  `safe-area-inset-bottom`. On desktop (≥769px) you get the prototype's phone
  frame preview, unchanged.
- The viewport meta uses `maximum-scale=1` so iOS doesn't zoom the prototype's
  sub-16px inputs — this preserves the exact 1:1 type scale.
- Overscroll containment, tap-highlight removal, and text-selection rules
  match the build doc's Step 1 list; reduced-motion is respected.

## Develop / build

```bash
npm install
npm run dev       # local dev server
npm run build     # production build -> dist/ (includes sw.js + precache)
npm run verify    # source-diff coverage check vs the prototype
npm run smoke     # jsdom runtime walk of the whole app
```

## Deploy (your step — the sandbox can't deploy)

1. Push this folder to a Git repo (GitHub etc.).
2. In Vercel: **New Project → import the repo**. Vercel auto-detects Vite
   (build `npm run build`, output `dist`). No config needed.
3. Point **sarno.app** at the project (Vercel → Settings → Domains).
4. On your iPhone, open the HTTPS URL in Safari → Share → **Add to Home
   Screen**. Standalone install and the service worker require HTTPS, so test
   installs on the real deploy, not the dev URL.

## Next steps (from the build doc)

- Supabase backend: schema + auth + persistence, with the privacy model
  becoming row-level security.
- The "Your day" summary on My Page is labeled "Preview — smarter AI summaries
  coming soon" — that's the seam for a real Claude API call later.
