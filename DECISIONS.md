# Decisions

Significant choices: the question, what we picked, what we rejected, and why.

## 2026-09-02 — PDF branding: many named profiles per plan type, chosen at export

- **Question:** Asked for gender-based PDF branding (nutrition/training ×
  male/female). But nothing in the app lets a coach set a client's gender —
  `client_measurements.gender` exists but only seed scripts write it, so for
  real clients it's always null. Reframed with the user to: a coach can keep
  **several named branding profiles per plan type** and pick one at export.
- **Picked:** `nutrition_pdf_settings` / `training_pdf_settings` go from one
  row per workspace to many, adding `name` + `is_default` (migration
  `091_pdf_branding_profiles.js`). Uniqueness moves from `workspace_id` to
  `(workspace_id, name)`; a partial unique index
  `<table>_one_default_per_workspace` (DB-only — PSL can't express it)
  guarantees exactly one default. Existing rows become each workspace's
  `Default` profile. A workspace that never saved settings still gets a
  synthesized default (id `''`) at read time — `getOrDefault*` becomes
  `get*PdfProfile(workspaceId, profileId?)`, falling back profileId →
  default → synthesized, never throwing (an export must always produce a
  PDF). Endpoints keep the per-type shape (see 2026-07-28) and gain
  `/:profileId`: `GET`/`POST /settings/:type` (list/create),
  `GET`/`PUT`/`DELETE /settings/:type/:profileId`,
  `POST /settings/:type/:profileId/duplicate` (server-side field copy,
  images included, into a "<name> copy" profile), and the logo/cover/
  background uploads move under `/:profileId`. Export + preview take
  `?profileId=`. The settings page gets a profile selector (new/duplicate/
  rename/delete/make-default); the plan builders keep a single "Export PDF"
  button — one profile exports on click, several open a dropdown to pick
  which.
- **Rejected:** (1) Gender-driven selection — no source of truth for client
  gender, and adding a client-gender field is a separate feature the user
  didn't want bundled. (2) Female-inherits-male overrides — a new
  inheritance concept; the user chose fully independent profiles, matching
  the 2026-07-28 no-shared-assets stance one level down. (3) A neutral
  "default" audience alongside male/female — moot once the feature stopped
  being gender-shaped.
- **Why:** Delivers the real need (switch branding at export) without
  depending on data the app doesn't collect, and reuses the existing
  per-type table split rather than inventing a parallel structure.

## 2026-07-28 — Nutrition and training PDF branding fully separated (no shared assets)

- **Question:** `pdf_settings` was one row per workspace shared by both
  nutrition and training exports — same logo, colors, and cover image for
  both. Asked to separate them so they don't share assets at all.
- **Picked:** Split into two fully independent tables, `nutrition_pdf_settings`
  and `training_pdf_settings` (migration
  `067_split_pdf_settings_by_plan_type.js` — renames the old table to the
  nutrition one, preserving its data, and creates the training one seeded
  from each existing row's shared/generic fields as a starting point rather
  than a blank slate). Every layer follows: two Prisma models, two
  `getOrDefault*PdfSettings` functions, two Zod schemas + CRUD handlers, two
  sets of upload endpoints (`/settings/nutrition/...` and
  `/settings/training/...`), and one settings page with a Nutrition/Training
  switcher at the top that both selects which settings are being edited and
  which sample the live preview renders — never two things a coach has to
  keep in sync manually.
- **Rejected:** A single table with a `plan_type` discriminator column and
  shared columns. Would need nullable/shared fields to somehow mean "used by
  both" while still allowing full independence, and every query needs an
  extra `WHERE plan_type = ...` a coach could get wrong by omission. Two
  tables make "these are unrelated" the default a query can't violate by
  accident.
- **Why:** Matches the explicit requirement (zero shared assets) as a
  structural guarantee rather than an application-level convention that
  something could quietly violate later.

## 2026-07-28 — PDF Settings image uploads: `react-aria-components` `DropZone`/`FileTrigger`, not a HeroUI component

- **Question:** The PDF branding settings page needed drag-and-drop image
  upload (logo, cover image, back cover image). Asked for "HeroUI's Drop Zone
  component" — does one exist?
- **Picked:** It doesn't. Checked the installed `@heroui/react` package's
  actual component exports and HeroUI's own docs (a direct URL for a
  "drop-zone" docs page 404s) — HeroUI ships no drag-and-drop component.
  It's built on top of `react-aria-components`, which does have `DropZone`
  and `FileTrigger` primitives, already a direct dependency in
  `client/package.json` (and already imported directly elsewhere, e.g.
  `client/app/providers.js`). Built `ImageDropZone` in
  `client/app/(coach)/[workspaceSlug]/settings/pdf/page.js` wrapping those
  unstyled primitives with this app's own Tailwind classes — the same
  relationship HeroUI's own themed components have to the same underlying
  library, just without HeroUI's layer in between for this one interaction.
- **Rejected:** Pulling in `react-dropzone` (a separate, unrelated library) —
  would duplicate functionality already available through a dependency this
  app already has, for no benefit.
- **Why:** Matches an existing pattern (importing primitives straight from
  `react-aria-components` when HeroUI doesn't theme something) rather than
  adding a new dependency for functionality already reachable.

## 2026-07-28 — PDF export: `pdf_settings` rescoped to workspace, not coach

- **Question:** `pdf_settings` existed in the schema (fully unused, scaffolded
  before the PDF export feature was built) keyed `coach_id -> users`, one row per
  user. The app's tenancy boundary everywhere else (`clients`, `nutrition_plans`,
  `training_plans`) is `workspace_id`, and a single user can own or belong to
  multiple workspaces (per the team-feature architecture). Should branding stay
  per-user, or move to per-workspace?
- **Picked:** Migrated the column to `workspace_id` (FK to `workspaces`, unique),
  in [server/migrations/066_pdf_export_settings.js](server/migrations/066_pdf_export_settings.js).
  Table had zero rows in every environment (confirmed before migrating), so no
  backfill was needed. Also generalized `cover_title`'s default from
  `"Nutrition Plan"` to `"Plan"` and added training-specific display toggles
  (`show_exercise_notes`, `show_sets_detail`, etc.) alongside the existing
  nutrition-specific ones, since v1 exports both plan types from one settings row.
- **Rejected:** Keeping `coach_id` as-is. Simpler migration (no FK swap), but bakes
  in a same-brand-across-workspaces assumption — a coach who later owns two
  differently-branded workspaces would get one shared identity across both,
  silently wrong rather than loudly broken.
- **Why:** Every other tenant-scoped table in this codebase is keyed by
  `workspace_id`; matching that boundary means PDF branding follows the same
  correctness rule the rest of the app already depends on (§5 of `CLAUDE.md`),
  rather than carrying a special-case exception discovered later the hard way.

## 2026-06-22 — Unified date display format

### One shared formatter, fixed `D MMM YYYY` shape
- **Question:** How should user-facing dates render across the client app?
- **Picked:** A single utility [client/utils/date.js](client/utils/date.js) exporting
  `formatDate` → `D MMM YYYY` ("4 Mar 2024") and `formatDateTime` →
  `D MMM YYYY, h:mm A` ("4 Mar 2024, 3:45 PM"). Every screen imports it.
- **Rejected:** Per-screen `toLocaleDateString(...)` calls (the prior state — each
  page picked its own options: `en-US`, `en-GB`, bare locale, 2-digit years, etc.),
  and locale-numeric output like `6/22/2026`.
- **Why:** Numeric dates are ambiguous internationally (`3/4` reads as Mar 4 or Apr 3).
  A fixed day-month-year shape with a spelled-out month is unambiguous and consistent.
- **Presentation only:** never used for API payloads, DB values, or date-picker values —
  those stay raw ISO/`Date`. Sorting, filtering (`dateRange`), and search are untouched.
- **Scope left as-is:** chat timestamp separators (Today / Yesterday / time / weekday) and
  compact chart-axis ticks keep their relative/compact forms — they aren't ambiguous dates.

### Localized via `Intl.formatToParts`, bound to the locale through a hook
- **Question (follow-up):** How do dates localize to the active language (en / ar)
  without scattering locale handling or losing the fixed shape?
- **Picked:** `formatDate`/`formatDateTime` in [client/utils/date.js](client/utils/date.js)
  take a locale and build the string from `Intl.DateTimeFormat(...).formatToParts()`,
  reassembled in our own `D MMM YYYY` order. Month names and AM/PM markers come from
  `Intl` (English "Mar"/"PM", Arabic "مارس"/"م"); we force Western digits with the
  `-u-nu-latn` extension and pick the separator per language (`,` vs Arabic `،`).
  React components consume them through [client/utils/useDateFormatter.js](client/utils/useDateFormatter.js),
  a hook that reads next-intl's `useLocale()` and returns the formatters pre-bound to the
  current locale — so the display switches language automatically.
- **Rejected:**
  - *Hardcoded month/meridiem tables* — `Intl` already has every locale's names; no upkeep.
  - *Relying on `Intl`'s own format string* — locale pattern order ("Mar 4" vs "4 Mar")
    and digit system vary by ICU version; assembling from parts keeps output stable.
  - *A mutable module-level "current locale"* — would race across concurrent SSR requests.
    The hook reads locale per render, which is request-safe.
- **Why parts, not `.format()`:** it gives localized month + meridiem while letting us keep
  the exact ordering, Western digits, and uppercase English meridiem the spec requires.
- Validated in [client/utils/date.test.js](client/utils/date.test.js): `4 Mar 2024`,
  `4 Mar 2024, 3:45 PM`, `4 مارس 2024`, `4 مارس 2024، 3:45 م`.

## 2026-06-17 — Training Mode (workout logging)

### Store logged sets as a JSON snapshot, not normalized tables
- **Question:** Where do per-set logged values (weight/reps/RIR/rest) live?
- **Picked:** The existing `workout_logs.exercises` JSONB column — one object per
  logged exercise, each with a `sets[]` array. No schema change, no migration.
- **Rejected:** New `workout_log_exercises` / `workout_log_sets` tables.
- **Why:** A log is a point-in-time *snapshot* of what was performed; it must not
  change when the coach later edits the plan. JSON keeps the snapshot self-contained
  and the table already existed (dormant) with this exact column. Aggregations
  (volume, est-1RM, progress) run over a bounded per-client set of logs in app code
  ([server/src/utils/workoutLogStats.ts](server/src/utils/workoutLogStats.ts)).

### Progress is keyed by `exercise_library_id` (fallback name)
- **Why:** So a client's progress for "Bench Press" persists across plan changes,
  where the plan-specific `training_exercises.id` would differ. Logging still records
  `exercise_id` too, for the "previous set" lookup within a plan.

### Custom SVG `LineChart` instead of a charting dependency
- **Picked:** A ~150-line dependency-free SVG component
  ([client/app/components/charts/LineChart.js](client/app/components/charts/LineChart.js)).
- **Rejected:** recharts / chart.js.
- **Why:** The client had no chart library; the need is a single themeable line series.
  recharts has known React 19 friction, and the bundled Next is a customized build
  (see [client/AGENTS.md](client/AGENTS.md)) — fewer moving parts is safer. Revisit if
  richer interactions (zoom, multi-series, annotations) are needed.

### Weight unit assumed kg
- **What:** Logged `weight` is a unitless number rendered as "kg".
- **Why:** No per-workspace unit setting exists today (primary market is Egypt).
- **Follow-up:** Add a per-workspace/client kg⇄lb preference; the stored number stays
  unit-agnostic so only display/entry conversion is needed later.

### In-progress session persisted to localStorage, saved only on Finish
- **Why:** Avoids a server-side draft model and extra endpoints for v1. A refresh
  resumes the session (keyed by `day_id`); Finish does the single POST. Trade-off:
  no cross-device resume — noted as a follow-up.

---

## Default Libraries & zero-friction onboarding (2026-06-22)

### Separate `master_*` tables for the global library (not a flag on tenant tables)
- **Picked:** Five dedicated tables — `master_exercise_library`, `master_exercise_equipments`,
  `master_exercise_muscle_groups`, `master_food_items`, `master_food_categories`
  (migration [022_default_libraries.js](server/migrations/022_default_libraries.js)).
- **Rejected:** (a) treating `workspace_id IS NULL` rows in the existing tables as the
  master set; (b) an `is_master` boolean on the tenant tables.
- **Why:** Master and tenant data never mix, so the Super Admin CRUD and the clone source
  can never accidentally leak across the tenant boundary, and tenant queries keep their
  `NOT NULL workspace_id` invariant. Cost: parallel models kept in sync by the clone engine.

### Libraries cloned in the background after signup commits (not inside the transaction)
- **Picked:** Signup commits user+workspace fast with `clone_status: 'pending'`; the response
  returns immediately and `cloneDefaultLibraries(workspaceId)` runs fire-and-forget
  ([server/src/lib/libraryClone.ts](server/src/lib/libraryClone.ts)). The onboarding screen
  polls `GET /auth/clone-status` until `ready`.
- **Rejected:** Cloning ~2,000 rows inside the signup transaction (slow signup, large tx).
- **Why:** Keeps signup latency flat regardless of catalogue size. `clone_status`
  (`pending|cloning|ready|failed`) makes the work observable and the clone idempotent
  (it short-circuits unless the workspace is fresh/failed), preventing duplicate cloning.
- **Follow-up:** In-process per CLAUDE.md §11 — single-instance only. Move to a real queue
  before horizontal scaling, and add a retry/sweep for `failed` workspaces.

### Builders create library records in context on empty search
- **What:** The exercise and food pickers show a "Create …" CTA when a search has no match;
  it creates the record (prefilled with the query) and adds it straight to the plan.
- **Why:** Removes the "go set up your library first" detour — fastest time-to-value.

## 2026-07-07 — Forms historical-integrity architecture

### Copy-on-Write versioning, sealed on first use
- **Question:** How should FitForce preserve historical form submissions/metrics
  so that editing or deleting a form never corrupts a client's past history?
- **Picked:** A real versioning system (`form_versions`/`form_version_questions`) where a
  version is freely editable in place until its first real-world use (an assignment or
  scheduler dispatch), at which point it seals permanently; the next edit after that
  transparently forks a new version. `forms.current_version_id` is the single source of
  truth for "current" (no per-row status enum). See
  [docs/forms-versioning-architecture-decision.md](docs/forms-versioning-architecture-decision.md).
- **Rejected:** (A) Snapshot-on-Assignment — cheaper but gives every request its own private
  snapshot with no shared version identity to compare/report on. (B) A manual Draft →
  Publish → Version workflow — same data model, but a human-gated publish step is a worse
  fit for how coaches actually edit forms and doesn't protect history if they forget to
  publish before editing.
- **Why:** Usage-driven sealing needs no UI ceremony and can't be bypassed by forgetting a
  step, while still giving full, comparable version history for future analytics/AI/audit
  use cases the ADR argues for.
- **Full writeup:** root-cause analysis in
  [docs/forms-architecture-investigation.md](docs/forms-architecture-investigation.md),
  architecture decision in
  [docs/forms-versioning-architecture-decision.md](docs/forms-versioning-architecture-decision.md),
  phase-by-phase implementation in
  [docs/forms-versioning-implementation-plan.md](docs/forms-versioning-implementation-plan.md).
- **Implemented:** all 7 phases (0–6) shipped on `feature/forms-versioning`. `form_questions`
  is fully retired (migration 039); `form_responses.question_id` and all historical-answer
  read paths now resolve against the immutable `form_version_questions` snapshot pinned at
  assignment time. The three destructive cascades identified in the investigation
  (`forms→form_requests`, `forms→check_in_schedules`, `forms→package_default_forms`) are now
  `RESTRICT`, backed by an application-layer 409 guard (archive instead of delete).

---

## 2026-10-02 — Fawaterak back as the default gateway, Paymob kept behind a switch
- **The question:** Card / wallet / Fawry checkout should use Fawaterak's dynamic invoice API (not static payment links) as the main gateway.
- **What we picked:** `PAYMENT_GATEWAY=fawaterak|paymob` (default `fawaterak`) selects the gateway in `billing.controller.ts::runCheckout`; `workspace_payments.gateway` (migration 093) records which one handled each payment so webhooks/status polling stay correct after a switch. Fawaterak webhooks land on `/api/payments/webhook/fawaterak`, authenticated by HMAC-SHA256 hashKey.
- **What we rejected:** Replacing Paymob outright (no fallback while Fawaterak is unverified live); static payment links (the design removed in `705d28d` — wrong amount on tier changes, no per-payment tracking).

---

## 2026-10-15 — Custom branding: plan capabilities and trainee-facing identity
- **The question:** Coaches on specific plans should brand the Client Portal and mobile app (logo, colors, banners). How is "which plans" decided, and what do trainees see of the coach's identity?
- **What we picked:**
  - `plans.capabilities` JSONB, keys registered in `server/src/lib/planCapabilities.ts`, edited in Admin → Plans. Branding is gated at read time by capability **and** subscription (`expires_at` — no grace, unlike the 3-day read-only grace used for data writes). Saved branding is hidden, never deleted.
  - Branding lives in its own tables (`workspace_branding`, `workspace_banners`), separate from the PDF settings tables. Image columns store storage **keys**, not URLs.
  - The **workspace name** is shown to trainees (identity, all plans). Individual team-member names stay hidden (a trainee talking to coach A today and B tomorrow gets confused) — so there is no separate `brand_name` column.
  - Trainee branding is resolved from the client JWT's workspace; the only pre-login surface is the public, slug-based `/client-portal/workspace`, which exposes theme fields only.
  - Write routes require `team.write` (owner or members who manage the team) rather than minting a new permission module, because member permissions are baked into JWTs.
- **What we rejected:** A hardcoded `['oneforce']` plan list (needs a deploy to change); reusing `plans.features` (display-only marketing strings); a per-workspace `brand_name` (conflicts with the actor-name policy); SVG logos in the MVP (script/XSS vector — raster only, re-encoded to WebP with `sharp`).
- **Follow-ups (not built):** custom domain, white-label emails, per-workspace admin override, favicon/PWA manifest per workspace, banner scheduling, server-rendered login branding.

---

## 2026-10-16 — Food categories: coach-driven "Merge categories" instead of a parent-category hierarchy
- **The question:** Swapping a food in a diet plan only offers foods with the *same* category, but the default library has ~21 overlapping categories (Beef Products / Poultry Products / Protein, Dairy / Dairy and Egg Products, …), so useful swaps are missing. How do we widen swap pools?
- **What we picked:** Let each coach merge their own food categories (`nutrition/food-categories` → select 2+ → "Merge…"). A merge rewrites `food_items.food_category` for that workspace to the target's name, deletes the source category rows, and logs it in `food_category_merges` (migration 099) so the latest merge can be undone. Swap logic is **unchanged** — it already means "same category". Needs both `nutrition.write` and `nutrition.delete` (a merge removes categories). Merges are one transaction under a per-workspace advisory lock; a category name that already exists (case-insensitive, trimmed) is reused, never duplicated. Plans, alternatives and swap history reference `food_item_id`, never a category, so they are unaffected. The portal/coach swap code reads `food_items.food_category` live; the `food_category` on plan items in `useNutritionPlan` is client state only and is never saved, so there is no snapshot to migrate (an editor open during a merge keeps the old value until reload — the UI says so). "Suggested merges" is a static, hand-edited list in `client/lib/foodCategoryMergeSuggestions.js`; nothing merges automatically.
- **What we rejected:** (1) A new top-level `food_groups` table / parent categories — new schema, clone pipeline, admin UI and API changes for something a merge achieves with no model change. (2) A database-wide data cleanup of every workspace's items — would override coaches' own filing and needs risky bulk writes on production. (3) Changing swap ranking/logic — out of scope; the pool is the problem, not the ordering.
- **Follow-ups (not built):** Phase 2 — the same merge on the master food categories in Admin → Libraries (so new workspaces start with a cleaner list; existing workspaces are never changed by it). Logged in `DEBT.md`: admin re-seed can resurrect merged categories; merge-log retention.

## 2026-10-31 — Self-host Alexandria and Noto Sans Arabic
**Question:** How should the app load its fonts, given `next/font/google` aborted a production deploy (Turbopack "queries have exactly one entry" while fetching Alexandria from Google at build time)?
**Picked:** Self-hosted variable woff2 files in `client/public/fonts/` with `@font-face` (unicode-range per script subset) in `client/app/fonts.css`; CSS variables `--font-sans-base` / `--font-landing` defined on `:root`.
**Rejected:** `next/font/local` (no per-file unicode-range, so Latin and Arabic files would override each other); retrying the Google fetch (build depends on network reachability from the server).
**Why:** builds no longer need to reach Google; no visual change (same families, weights 400-700, same subsets).

## 2026-11-06 — Demo Client: one flagged sample client per new workspace
- **The question:** Only ~18% of signups add a real client. How do we let a new coach see the diet, the client app and tracking without a real client, without polluting limits, stats or money?
- **What we picked:** On the first dashboard load of an eligible workspace (no real client, libraries cloned, never had/deleted a demo), `modules/demoClient` creates one client with `clients.is_demo = true` plus sample plans, forms and check-ins (weight/waist/body-fat via metrics), package, payment methods, transactions, chat and observations (medical history is a bilingual `Injury/Pain` observation). Workspace-level rows (`packages`, `payment_methods`, `forms`, `transactions`) carry their own `is_demo`. The seeding is one transaction behind a conditional `UPDATE workspaces SET demo_client_created_at` claim, so two simultaneous dashboard loads create one demo. All text and numbers live in `demoClient.content.ts`. Deleting removes everything and sets `workspaces.demo_client_deleted_at`, which is what stops it ever coming back. If a real client started using the demo package/form, that row is kept and un-flagged. Funnel steps (`opened`, `edited`, `viewed_app`, `welcome_seen`, `deleted`) are first-time rows in `demo_client_events`; "added a real client" and its delay come from `clients`, not events. Admin → Demo client compares signup cohorts before/after the first demo.
- **Excluded from:** the client limit (`seatLimits`), dashboard, landing stats, operations/KPI/queue, admin + follow-up client counts, insight "first X" triggers and finance totals (rows are shown with a Demo badge, never summed).
- **What we rejected:** A 50/50 A/B test (you chose to give it to everyone, so impact is read as before/after cohorts, which is weaker evidence). A shared global demo workspace (cannot be edited per coach, and "view in app" needs a real client login). Counting the demo toward the limit then refunding the slot (every counter would need the same exception anyway).
- **Follow-ups:** see `DEBT.md` 2026-11-06 — Demo client.

## 2026-11-18 — Slowness fix: cut repeated per-request work instead of (first) buying capacity

- **Question:** "All pages slow in production" with no deploy since Nov 6. The server is a
  single 1-vCPU VPS running API, web, Postgres and nginx; evenings saturate the core.
  Upgrade the VPS, or remove wasted work first?
- **Picked:** remove wasted work first (cheap, reversible, and needed either way), keep the
  VPS upgrade as a separate decision. Changes: (1) 30 s in-process cache of a portal
  client's effective access (`subscriptionPolicies/clientAccessCache.ts`) — every portal
  request used to run about eight queries to recompute it; (2) 30 s in-process cache of the
  coach session row (`auth/sessionCache.ts`); (3) `GET /messenger/unread-count` so the
  sidebar stops downloading the whole threads list every 5 s; (4) visibility-aware polling
  (`lib/visiblePolling.js`) and slower intervals for the portal nav badges and coach bells;
  (5) Socket.IO reconnect backoff; (6) migration 113, indexes on five unindexed foreign keys.
- **Staleness rules:** caches are cleared at once by every write that changes what they
  answer (logout; freeze create/update/delete; archive/restore; any transaction write;
  policy saves). The TTL (`CLIENT_ACCESS_CACHE_TTL_MS`, `SESSION_CACHE_TTL_MS`, 0 disables)
  is the backstop for changes that bypass those paths, e.g. a plan activation moving a
  client's first-activation date.
- **Rejected:** a shared cache (Redis) — one API process, and a new moving part is not
  justified; caching the whole `GET /messenger/threads` response — still does the heavy
  work on a miss and hides the real problem (a poll that should be a COUNT); `CREATE INDEX
  CONCURRENTLY` — tables are under 30k rows, so a plain index in the migration transaction
  is milliseconds and leaves nothing half-built.
- **Not changed here (needs the server owner's OK):** nginx has no `/socket.io/` route for
  my.fitforce.app, so the coach app's socket client failed against Next.js (about 30 % of all
  requests); pm2's 800 MB `max_memory_restart` restarts the API several times a day.

## 2026-11-18 — Big workspaces (10,000 clients): bulk statuses, a request gate and a V8 heap cap

- **Question:** does a workspace with 10,000 clients work, and what gives way first? Measured locally (seeded
  10k clients, 30k transactions, 50k messages, 20k form requests): everything answered 200, but the full-list
  pages (Clients, Messenger, Plans queue, Finance) take 0.5-1.5 s and 4-10 MB each, the nightly status sync
  would have run about 130 s of serial queries, and six heavy requests at once pushed the API to 914 MB (above
  pm2's 800 MB restart limit) even though the live heap stayed near 154 MB.
- **Picked:** (1) `computeStatusesForClients` fetches the whole workspace with three set-based raw queries from
  1,000 clients up (Prisma spent about a second on a 10,000-id IN list; the database itself needs about 22 ms)
  and keeps per-client results for 30 s (`CLIENT_STATUS_CACHE_TTL_MS`, 0 disables), cleared by every write that
  changes a status, including plan activation, which is cleared only after its transaction commits;
  (2) the nightly snapshot sync runs per workspace through that function (130 s -> 0.6 s steady state);
  (3) the dashboard reads signup dates from the rows it already loads; (4) the queue response no longer carries
  the unused duplicate `answers` map; (5) a shared gate (`heavyRequestGate.ts`) lets 2 heavy list requests run at a
  time and queues the rest, in order, dropping callers that disconnect while waiting; (6) production runs the API
  with `--max-old-space-size=512`: capping V8's heap took the peak from 882 MB to 497 MB (384 MB cap) or 412 MB
  (256 MB cap) with no errors, because pm2 restarts on total RSS and V8 otherwise lets garbage pile up.
- **Rejected:** reading the clients list through raw `pg` instead of Prisma (3.5x faster for wide rows, but it
  changes column types and touches the whole mapper: left for the pagination work); a Redis cache (single
  process); raising only the pm2 limit (hides the growth instead of bounding it).
- **Not done:** server-side pagination, filtering and sorting for the Clients, Finance, Messenger and Plans queue
  pages. Those pages load every row and filter in the browser; this is the real limit at 10,000 clients (see
  DEBT.md, 2026-11-18). Local timings are noisy (single samples swung 2x between runs on a shared dev machine),
  so only the large effects above should be trusted.

---

## 2026-11-28 — Academies (Phase 1): branding and permanent attribution
- **The question:** An academy that trains new coaches wants a white-label sign-up page for its students. How do we group workspaces under an academy without a billing engine, and how does the page get branded?
- **What we picked:**
  - `organizations` (an academy) is a new table; `workspaces.organization_id` / `attributed_at` are nullable and set once, when the workspace is created. A database trigger refuses any later change, so attribution is permanent (corrections are a manual SQL fix).
  - Students are normal workspaces that pay FitForce through the existing flow. Nothing about plans, limits or billing changed in Phase 1.
  - One slug namespace (`server/src/lib/slugRegistry.ts`) for workspace slugs, academy slugs and reserved names, enforced under an advisory lock in every create/rename path. `register` used to skip the reserved list and `PUT /auth/workspace-slug` used to skip it too; both now go through the registry.
  - The academy page lives at `<academy>.<root>`. `proxy.js` asks the API whether a subdomain is an academy (cached 60 s, fails open to the old workspace-portal behaviour) and rewrites only the pre-login pages to `/academy/<slug>/…`. Behind `ACADEMIES_ENABLED` (server and client, default off): while off, nothing new runs.
  - The coach shell is branded from the workspace's attribution (`/auth/me` → `currentWorkspace.academy`), not from the host, because coaches work on `my.<root>` after login. Theme = logo + `--accent` (via the existing `brandTheme`) + a "Powered by FitForce" credit.
  - An existing coach who joins gets a **new** workspace through `POST /academies/:slug/join` (idempotent: a coach who already has an academy workspace gets that one back). Nothing is merged, because `users.email` is globally unique.
  - Students' own clients keep seeing the student's own branding (`custom_branding` capability); mobile is untouched.
- **What we rejected:** branding by host only (breaks on `my.<root>`); a separate academy login host cookie (the existing `COOKIE_DOMAIN` already covers every `*.<root>`); an attribution-change endpoint (permanence is the point); letting the client send an academy id (it sends a slug that the server resolves, and anything unknown or archived is ignored so a stale link never blocks sign-up).
- **Follow-ups:** per-academy plan sets, commission and statements were built in Phase 2 (next entry). Still not built: an academy dashboard, custom domains, mobile branding, self-serve academy billing.

---

## 2026-11-29 — Academies (Phase 2): plan sets, commission, statements
- **The question:** An academy's students pay FitForce directly. Each academy should show either the main site's plans or its own set (some hidden from the public site), and earn a commission on what is collected from its students, with a monthly statement and manual payouts.
- **What we picked:**
  - **One catalog service** (`lib/planCatalog.ts`) decides which plans anyone sees: the public pricing (`/api/plans`), an academy page (`/api/academies/:slug/plans`) and the in-app picker (`/api/billing/available-plans`). `plan_variations.is_public = false` hides a variation from the public pricing (a plan whose variations are all hidden disappears). An academy in `custom` mode offers exactly the variations assigned to it (`organization_plan_variations`); in `public` mode it offers the public plans.
  - **Hiding is enforced at checkout**, not just on the page: `create-invoice` refuses a hidden variation unless the workspace's academy has it assigned or the workspace is already on it (so renewals never break). Public variations stay purchasable by everyone, including academy students.
  - **Commission is one row per collected payment** (`organization_commission_entries`), written inside `applyPayment`'s transaction, the choke point of every payment path (gateway, callback, poll, admin manual, add-ons). Base = cash collected after any upgrade credit, gross of gateway fees; the academy's rate is snapshotted on the row. `commission_months` counts from the workspace's attribution date; NULL (the default) is lifetime. Un-paying or refunding a payment voids its row, re-paying revives it at the then-current rate, and correcting a paid payment's amount resyncs the row at its snapshotted rate.
  - **Statements are monthly, in Cairo time**, computed from the entries; payouts (`organization_payouts`) are recorded by hand and subtracted. A negative balance (overpaid) is shown, not hidden. There is no automatic payout.
  - **Attribution stays permanent, so an archived academy keeps serving its existing workspaces' plans and keeps earning commission**; the `ACADEMIES_ENABLED` flag switches off only the user-facing academy pages, never plans, renewals or commission recording.
  - **The academy `/plans` page** reuses the plan picker and a new `PlanCheckout` dialog; sign-in returns to it through `?next=`, matched against a fixed allow-list of exact paths (never parsed as a URL).
- **What we rejected:** commission computed live from payments × the current rate (a rate change would rewrite history); netting gateway fees (not known per payment today); automatic payouts; hiding variations only on the pricing page (an id would still check out); a per-academy price override (assign hidden variations instead).
- **Not done / follow-ups:** the checkout dialog now exists in four copies (register wizard, Subscription page, upgrade popup, `PlanCheckout`); only partial refunds are not modelled (a payment is paid or not); an academy-facing dashboard to see its own statement.

## 2026-11-29 — Academy landing page: the shared landing, rendered with an academy's content
- **The question:** `<academy>.<root>/` should be a full landing page that an admin can customise per academy (colours, logos, hero image and text, any text on the page, which sections show, FAQ, contact link, SEO) in English and Arabic, without forking the FitForce landing page, which is being redesigned in parallel.
- **What we picked:**
  - **One set of components.** The landing page is a registry of sections (`lib/landingSections.js`) rendered by `LandingPage`. Everything that was hard-wired and is not copy (logo, contact link, hero image, demo video, plans source, legal-link base, dashboard URL) moved into a landing-content context whose defaults are FitForce's values, so the main page is byte-identical (checked by comparing server-rendered HTML in both languages and screenshots). The accent colour became three CSS tokens via a re-runnable codemod. Rules for the redesign are in `docs/landing-contract.md`.
  - **Text is overlaid on the real messages.** An academy stores a sparse map keyed by `lp.*` path per language; the server page merges it over `en.json`/`ar.json` and gives the components a nested provider. Anything left empty falls back to the FitForce default in the *same* language; the Admin editor generates its fields from the messages, so a new string appears there with no extra work. Free-length lists (FAQ, quick questions) are replaced whole; fixed-length arrays are overridden by index.
  - **Plain text only.** No `<` `>`, no braces except the default text's own `{placeholders}`, which must all be kept (map generated from `en.json` into `server/src/lib/landingPlaceholders.json`, freshness checked by tests on both sides). The ICU plural `pricing.seats` stays locked. Colours are validated hex and must be legible on the dark page; images are re-encoded to WebP and can only live in the academy's own `branding/org-<id>/landing/` folder; contact links are WhatsApp number, https URL or e-mail.
  - **Draft and published copies in one table** (`organization_landing_pages`, JSONB, optimistic `version`). Publishing is blocked until there is a contact link and the Arabic hero title, hero subtitle and SEO description exist. No contact link also hides every contact button on the page: there is no fallback to FitForce's number.
  - **Server-rendered** from the public endpoint `GET /api/academies/:slug/landing` (cached 30 s on the API and in the Next data cache; plans 60 s). The Admin preview uses a 30-minute signed token (`?preview=`) that shows the draft, uncached and `noindex`.
  - **Pricing shows only the academy's plan set** (the Phase 2 catalog); it never falls back to the public plans. Hidden-by-default sections for academies: live FitForce stats, the FitForce app demo, the FitForce coaches.
  - **Meta Pixel and Clarity are off on academy hosts** (the proxy sets an `x-academy-slug` header from the verified host; the root layout reads it). FitForce's own visitor tracking stays, for attribution.
  - **`?lang=en|ar` on an academy host** only sets the request locale header (used by the Admin preview). It sets no cookie, every variant's canonical is the base URL and `?lang`/preview responses are `noindex`.
- **What we rejected:** a second landing page for academies (drifts from the redesign); free-form HTML or Markdown in text (XSS, broken RTL); storing the config as a typed form per field (every new string would need a schema change); a separate table per language; an academy-facing editor (out of scope for now); publishing with FitForce's Arabic headline or WhatsApp number as a silent fallback.
- **Not done / follow-ups:** see the DEBT.md entries of the same date (text overrides are keyed by message path, so renaming a key silently drops an academy's override; the full server suite has not been run to completion on this branch).
