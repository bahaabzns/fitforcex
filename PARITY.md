# PARITY.md — Web ↔ Mobile Parity Tracker

Companion to [`docs/mobile-parity-audit.md`](docs/mobile-parity-audit.md) (the full baseline audit, 2026-07-08) and
[`docs/mobile-parity-implementation-report.md`](docs/mobile-parity-implementation-report.md) (the catch-up pass that
followed it). Those were one-time, full-codebase reads — too expensive to repeat for every change. This file is the
lightweight, ongoing version: every commit that touches the client web portal gets a one-line entry here, and entries
get worked off into `mobile/` periodically instead of via another full audit.

**Scope:** `client/app/(client)/portal/**` (and shared code it pulls in, e.g. `client/app/components/nutrition/*`,
`client/utils/*`) vs. `mobile/lib/`.

A `post-commit` git hook (`.githooks/post-commit`) auto-appends a stub line to **Pending** whenever a commit touches
scoped paths — see the one-time setup note at the bottom. The hook only knows a matching file changed; it can't know
*what* changed semantically or whether it's mobile-relevant (pure refactors, copy tweaks, etc. still get logged) —
fill in the real one-liner and prune non-relevant stubs when you triage.

Format:
```
- [ ] YYYY-MM-DD — <commit-sha> — <area> — <one-line what changed, and why it matters for mobile>
```
Move a line to **Ported** when mobile catches up, with the mobile commit sha.

---

## Pending
- [ ] 2026-12-14 — bb7b4fc9 — exercise tracking labels (shared util) — the tracking type/metric i18n key maps moved into `client/utils/exerciseTrackingTypes.js` for the coach exercise library; no client portal behaviour changed, nothing to port — prune at triage
- [ ] 2026-11-18 — a350d7cc — client portal polling (web) — the web portal nav badges/unread count/messages page now poll only while the tab is visible (unread 30 s, badges 60 s, chat 5 s while open) and the bottom nav no longer prefetches pages; mobile `messages_page.dart` still polls every 5 s with no pause when the app is backgrounded (the OS normally suspends timers, so low priority) and shares the same API, so it benefits from the new server-side access/session caches without any change — consider pausing its timer on `AppLifecycleState.paused`, then prune at triage
- [ ] 2026-11-06 — 69ca4a2a — client portal login (web) — the login page fills the demo client's email/password when opened with demo_email/demo_password (only for the reserved @fitforce.demo address) and the slug-subdomain redirect now keeps the query string; the nutrition builder panels only gained data-guide attributes (coach web only); the mobile app login has no equivalent and nothing to port — prune at triage
- [ ] 2026-10-30 — 4d06ca4 — TODO(area) — "refactor: extract shared MessageList from Messenger page" touched: client/utils/messengerThread.js — fill in what changed and why it matters for mobile
- [ ] 2026-10-30 — 0de907b — messenger replies (client portal chat) — clients can reply to a specific message (quote on the bubble, preview above the input, tap-to-jump); mobile messages page was ported in the same commit (swipe, long-press menu, quote) — prune at triage
- [ ] 2026-10-28 — d4e1d4c — nutrition builder panels (coach web) — panels accept a readOnly prop (no edit controls, values shown as labels) for the Messenger client quick view; the client portal and builder pages are unchanged; coach web only, no mobile app equivalent — prune at triage
- [ ] 2026-10-18 — 8c112fd — nutrition builder (coach web) — sortable rows no longer block touch scrolling, notes start collapsed, cycle macro summary can be folded; coach web layout only, no mobile app equivalent — prune at triage
- [ ] 2026-10-18 — adf871a — calorie calculator (coach web) — unit inputs shrink to their column so the grid no longer overflows horizontally; CSS-only fix, no mobile app equivalent — prune at triage
- [ ] 2026-10-18 — c3dae66 — food picker / food form / merge categories (coach web) — phone bottom-sheet layout: compact rows instead of wide tables, stacked EN/AR fields, pinned action footer; coach web only, no mobile app equivalent — prune at triage
- [ ] 2026-10-16 — 8617626 — TODO(area) — "feat: add food category merge, bulk food item actions and form labels" touched: client/app/components/nutrition/FoodForm.js client/app/components/nutrition/MergeCategoriesModal.js — fill in what changed and why it matters for mobile
- [ ] 2026-10-15 — ca82d48 — TODO(area) — "feat: search food items by English or Arabic name" touched: client/app/components/nutrition/FoodItemsModal.js — fill in what changed and why it matters for mobile
- [ ] 2026-10-14 — 735cf99 — TODO(area) — "feat: make client details and plan builders mobile responsive" touched: client/app/components/nutrition/MiddlePanel.js client/app/components/nutrition/RightPanel.js — fill in what changed and why it matters for mobile
Nothing outstanding. The two stub lines the post-commit hook added for `feb9e68` (subscription page) and `76da43d`
(food diary/adherence) were re-logs of features already tracked below under their prior "(uncommitted)" placeholder —
pruned here, real SHAs filled in on the existing **Ported** rows instead. The 2026-08-23 audit backlog (17 items) and
both web features that triggered it are all ported.

## Ported

- [x] 2026-10-15 — 6acfad1 — branding — Custom branding (plan-gated): coach logo, primary/accent colors, home banners and welcome message in the Client Portal; branding is hidden immediately when the plan lacks the `custom_branding` capability or the subscription expired. Mobile ported on the same branch (`feature/custom-branding`): `core/branding/*` (provider + `PortalBranding`), `AppTheme.lightFor/darkFor`, `BrandLogo`, `PortalBannerCarousel` on Home. Not yet ported: coach logo/colors on the pre-login screens (workspace picker already shows `logoUrl`).
- [x] 2026-09-17 — b5eac78 — notifications — Grouped message.received notifications (2+ from the same client thread) labeled the whole group with `metadata.actorName` from `group.items[0]` — wrong when the group spans more than one team member's messages, and a name leak either way per b575bc3's policy below. Now a generic "N new messages" label and icon, never a name. Mobile's notification list already never parsed `metadata`/actor fields (title is server-generated and generic), so it was already compliant — no mobile change needed.
- [x] 2026-09-05 — b575bc3 — messenger — Client-facing messenger header showed the coach/workspace's real name (sourced from workspace.name), leaking it to clients; now always the generic "Your Coach" fallback. Mobile fixed in the same commit (messages_page.dart) — no separate mobile sha.
- [x] 2026-09-05 — 1a55d96 — forms — Check-in stayed 'pending' after the check-in dispatcher tick, then went invisible/unfillable once the unrelated scheduleFormDispatcher cron stamped it 'sent' (every client surface only recognized 'pending'), fixed. Mobile fixed in the same commit (forms_page.dart, form_fill_page.dart, form.dart) — no separate mobile sha.
- [x] 2026-08-23 — fbf2f9e — training — Stale/invalid resumed session redirect loop, fixed. mobile `62991d3`.
- [x] 2026-08-23 — 55801f1 — training — YouTube Shorts embed regex, fixed. mobile `216fa6a`.
- [x] 2026-08-23 — 5a00416 — messenger/access — Logout on the expired/frozen trap screen, added. mobile `c866912`.
- [x] 2026-08-23 — 3b13794 — messenger — Composer send/edit/attachment failures now surfaced, fixed. mobile `49ea234`.
- [x] 2026-08-23 — 6d7e627 — home — Duplicate Progress-tab submission timeline, removed. mobile `dc8185d`.
- [x] 2026-08-23 — 19e00c0 — training — Arabic exercise/muscle/equipment names, added. mobile `9ea06d5`.
- [x] 2026-08-23 — cd6f287 — training — History cards redesigned, client-initiated delete added. mobile `c8e5410`.
- [x] 2026-08-23 — 1cd7303 — training — YouTube playback-error fallback (external link), added. mobile `a5aee7d`.
- [x] 2026-08-23 — 6d7e627 — home — Action Needed strip, added. mobile `6fd9bb0`.
- [x] 2026-08-23 — dd9c85f — forms — Edit a submitted answer + view its edit history, added. mobile `9c3f133`.
- [x] 2026-08-23 — fa12b25 — insights — Insights/Feedback subsystem (banner, prompts, feedback entry), added. mobile `843c8a7`.
- [x] 2026-08-23 — 93424dc — nutrition — Food swap (search/swap/reset, allow_food_swap flag), added. mobile `e2b527f`.
- [x] 2026-08-23 — 0c7b7fa — training — Exercise tracking categories (Sets&Reps/Time-Based) + RPE, added. mobile `302f612`.
- [x] 2026-08-23 — 17a0627 — training — Autosave/draft-resume (debounced PUT + server-side draft recovery), added. mobile `0b17c32`.
- [x] 2026-08-23 — cf0500a — training — Day-preview re-architecture (shared session UI, resumable/minimizable sessions, live "Continue {day}" state), added. mobile `9298d1c`.
- [x] 2026-08-23 — 0a7f9bc — training — Post-session completion page (stats, star+text feedback via the Insights subsystem), added. mobile `43bb7af`. Chime omitted — no audio-synthesis dependency added for it; see the commit note.
- [x] 2026-08-23 — 83821a8 — training — First-time hint mechanism (5 surfaces), added. mobile `f73765a`, re-ported to an anchored popover matching web (uncommitted) — see the commit note on `f73765a` for why it originally shipped as a SnackBar.
- [x] 2026-08-23 — 76da43d — nutrition — Food Diary + Adherence (checklist + history), added. mobile `54e22a6`.
- [x] 2026-08-23 — feb9e68 — profile — Subscription page (plan card, period/progress, renew CTA, payment history), added. mobile `e9260b4`.

---

## One-time setup (per clone/machine)

Git hooks in `.git/hooks/` aren't version-controlled or auto-active, so this repo points git at a tracked hooks dir
instead. Run once per machine:

```sh
git config core.hooksPath .githooks
```

Without this, the hook exists in the repo but won't fire, and nothing gets logged automatically.
