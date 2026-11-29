# DEBT.md — Technical Debt Register

Format:
```
## [date] — [file]
**Type:** Shortcut / Knowledge / Dependency / Documentation
**What:** One sentence
**Why it matters:** Consequence if ignored
**Effort:** Small / Medium / Large
**Priority:** High / Medium / Low
```

---

## 2026-05-25 — All recent commits
**Type:** Knowledge
**What:** Last 5 commits use non-standard messages ("payments, landing", "payment", "fix stuff"-style) that violate the commit format rule in CLAUDE.md.
**Why it matters:** History becomes unreadable. Can't grep for `feat:` / `fix:` to understand what changed and when.
**Effort:** Small (adopt format going forward — no retroactive rewrite needed)
**Priority:** High
✅ RESOLVED 2026-06-04 — Adopted correct format in all subsequent commits. No retroactive rewrite needed.

---

## 2026-09-02 — server/src/modules/pdfExport (orphaned profile images on delete)
**Type:** Shortcut
**What:** `DELETE /settings/:type/:profileId` removes the row but not the logo / cover / background images it referenced in object storage — the stored values are public URLs, not raw keys, so reversing them to issue a storage delete isn't wired up (same reason `removeNutritionLogo` etc. never deleted files). Profile delete makes this worse: it can orphan several images at once, not just one on replace.
**Why it matters:** Slow storage bloat; no correctness impact. Grows with how often coaches churn profiles.
**Effort:** Medium (store raw keys alongside URLs, or a periodic reconcile job that deletes `pdf-settings/*` objects no row references)
**Priority:** Low

## 2026-06-24 — client (no toast system)
**Type:** Shortcut
**What:** The Client Archiving spec asked for toast notifications, but the app has no toast/sonner system wired up (only documented in DESIGN_SYSTEM.md). Archive/restore/delete feedback uses inline success messages + redirect instead.
**Why it matters:** Inconsistent UX vs. the design intent; future success/error feedback will keep reinventing inline banners until a shared toaster exists.
**Effort:** Medium (add a Toaster provider + useToast hook, migrate inline banners)
**Priority:** Low

## 2026-06-24 — server/prisma (unused workspaces column)
**Type:** Shortcut
**What:** workspaces.client_deletion_strategy is no longer read or written — the deletion strategy is now chosen per-deletion in the danger-zone modal. The column remains with its default.
**Why it matters:** Dead column; a future reader may assume it drives behavior.
**Effort:** Small (drop column in a follow-up migration)
**Priority:** Low

## 2026-06-24 — server/src/modules/clients (anonymize scope)
**Type:** Shortcut
**What:** Permanent-delete "anonymize" scrubs the clients-table PII (name/email/phone/password) only; coaching notes in client_observations are left intact (the modal copy reflects this — name/email/phone).
**Why it matters:** If "notes" anonymization is later required, anonymizeClient must be extended.
**Effort:** Small (clear client_observations.content on anonymize)
**Priority:** Low

---

## 2026-05-25 — Project root (all doc files)
**Type:** Documentation
**What:** PROJECT.md, DEBT.md, DEPENDENCIES.md, GLOSSARY.md, WHY.md, LEARNING.md, REVIEWS.md were never created at project start.
**Why it matters:** No record of decisions, dependencies, or learning. Debt accumulates invisibly.
**Effort:** Small (addressed this session — files created 2026-05-25)
**Priority:** High
✅ RESOLVED 2026-05-25 — All documentation files created in session opening debt fix.

---

## 2026-05-25 — client/app/components/LandingPricing.js (lines 131–134)
**Type:** Shortcut
**What:** Commented-out `<h3>` and `<p>` header block left inside the `isInline` branch — dead code, never rendered.
**Why it matters:** Violates "no commented-out code" rule. Adds noise and confusion for future readers.
**Effort:** Small (delete 4 lines)
**Priority:** Medium
✅ RESOLVED 2026-05-25 — Removed commented-out block.

---

## 2026-05-25 — client/app/(coach)/[workspaceSlug]/settings/billing/page.js (line 43)
**Type:** Shortcut
**What:** `loadBilling` is a plain function defined inside the component body, referenced in two `useEffect` hooks. This creates a stale closure risk — if state or props it depends on change, the effects won't re-run with fresh values.
**Why it matters:** Could cause silent data staleness bugs if `loadBilling` ever needs to read component state or props.
**Effort:** Small (wrap in `useCallback` with correct deps array)
**Priority:** Medium
✅ RESOLVED 2026-06-04 — Wrapped in `useCallback([t])`, mount effect deps updated to `[loadBilling]`.

---

## 2026-05-25 — client/app/(coach)/[workspaceSlug]/settings/billing/page.js (lines 113–114)
**Type:** Knowledge
**What:** `isFreePlan` expression uses mixed `&&` / `||` without parentheses, making operator precedence non-obvious. The last `|| subscription?.planDisplay?.toLowerCase() === 'free'` evaluates independently of the first condition.
**Why it matters:** Logic is harder to reason about and could produce unexpected `true` values. Not currently a bug but fragile.
**Effort:** Small (add explicit parentheses or rewrite as a single clear condition)
**Priority:** Low
✅ RESOLVED 2026-06-04 — Added explicit outer parens; simplified `=== null || === undefined` to `== null`.

---

## 2026-05-25 — client/app/components/Sidebar.js (line 77)
**Type:** Shortcut
**What:** `handleLogout` uses `console.log(err)` on error instead of `console.error(err)`.
**Why it matters:** Minor — errors won't appear in browser error filters, and sensitive stack traces could be logged at wrong severity.
**Effort:** Small (one-character fix)
**Priority:** Low
✅ RESOLVED 2026-05-25 — Changed to `console.error`.

---

## 2026-05-25 — Project structure
**Type:** Knowledge
**What:** No `dev` branch exists — all active development is committed directly to `main`.
**Why it matters:** `main` should be production-only per CLAUDE.md branch strategy. Direct commits to main skip the safety buffer of a dev branch.
**Effort:** Small (create `dev` branch, establish branch workflow going forward)
**Priority:** High
✅ RESOLVED 2026-05-25 — Created `dev` branch from `main`. `feature/load-plan` merged and cleaned up. All future feature branches will branch off `dev`.

---

## 2026-05-25 — server/server.js + all API routes
**Type:** Shortcut
**What:** `mutationLimiter` (100 req/min) is applied to all HTTP methods including GETs on every API route. The training and nutrition pages trigger N+1 fetches on load (1 summary + 1 per plan), so a coach with many clients could hit the cap.
**Why it matters:** Could cause 429s on the training/nutrition pages for workspaces with large plan counts — the same root cause that caused the `uploadLimiter` 429 on `workspace-library`.
**Effort:** Medium (split into `readLimiter` with higher cap and `mutationLimiter` applied only to POST/PUT/DELETE, or migrate plan fetching to a single bulk endpoint)
**Priority:** Medium
✅ RESOLVED 2026-06-04 — Added `readLimiter` (500/min). Added `apiLimiter` middleware that routes GETs to `readLimiter` and mutations to `mutationLimiter`. All API routes now use `apiLimiter`.

---

## 2026-05-25 — client/app/components/LoadPlanModal.js (line 87)
**Type:** Shortcut
**What:** The workspace-library fetch in `useEffect` has no AbortController cleanup, so `setPlans` can be called after the modal unmounts if the request is still in flight.
**Why it matters:** Benign in React 18 (no crash), but produces a stale state update. Clean pattern is to abort on cleanup.
**Effort:** Small (add AbortController, pass `signal` to axios)
**Priority:** Low
✅ RESOLVED 2026-06-04 — Added AbortController; signal passed to axios; cleanup returns `controller.abort()`.

---

## 2026-06-04 — server/lib/planEngine.js
**Type:** Knowledge
**What:** planEngine.js was refactored (~426 line diff) with no automated test coverage in place.
**Why it matters:** Any regression in plan creation, insertion, or serialization will only surface at runtime when a coach reports broken plan behaviour. No safety net exists.
**Effort:** Medium (write integration tests covering insertPlanTree, serializePlanRow, and the main CRUD paths)
**Priority:** High
⚠️ BLOCKED 2026-06-04 — No test runner configured (package.json has no `test` script). Requires Jest setup before tests can be written. Remains High priority.

---

## 2026-06-04 — client/app/(client)/portal/login/*
**Type:** Knowledge
**What:** portal/login/error.js, portal/login/loading.js, portal/login/page.js, and portal/page.js were deleted. The assumption is that root-level auth covers these routes, but no redirect audit was done.
**Why it matters:** A broken or missing redirect leaves clients hitting a dead-end URL with no visible error.
**Effort:** Small (audit middleware redirect paths for /portal and /portal/login)
**Priority:** Medium
✅ RESOLVED 2026-06-04 — Audited: login now lives at `/portal/[coachSlug]`. Old `/portal` fallback in layout.js pointed to deleted page — fixed to redirect to `/` instead.

---

## 2026-06-08 — client/app/(auth)/verify-email-required/page.js
**Type:** Shortcut
**What:** The "Verify later" `onPress` handler is inlined inside the JSX instead of being extracted to a named function above the return.
**Why it matters:** Inline handlers cause the function to be re-created on every render and make the component harder to read and test.
**Effort:** Small (extract to `const handleVerifyLater = () => ...` above the return statement)
**Priority:** Low

---

## 2026-06-08 — client/app/(auth)/login/page.js
**Type:** Documentation
**What:** `<a href="/forgot-password">Forgot password?</a>` uses a hardcoded string instead of `t('forgotPassword')` like all other text in that file.
**Why it matters:** This string won't be translated when Arabic locale is active — a broken experience for Arabic users.
**Effort:** Small (add `forgotPassword` key to auth translation files and use `t('forgotPassword')`)
**Priority:** Medium

---

## 2026-06-08 — client/app/(coach)/[workspaceSlug]/nutrition/page.js (line 952)
**Type:** Shortcut
**What:** `console.error` left in the nutrition page (line 952) — logs internal error details to the browser console.
**Why it matters:** Exposes implementation details in production; violates the pre-commit checklist rule on sensitive console output.
**Effort:** Small (remove the console.error call)
**Priority:** Low

---

## 2026-06-08 — messenger/page.js + portal/messages/page.js
**Type:** Shortcut
**What:** handleSend and handleToggleStatus swallow errors silently — user gets no feedback when a send or status toggle request fails.
**Why it matters:** A network failure looks identical to success; user thinks message sent but it didn't.
**Effort:** Small (add inline error state or toast on catch blocks)
**Priority:** Medium

---

## 2026-06-08 — messenger/page.js (566 lines)
**Type:** Knowledge
**What:** Coach messenger page exceeds the 200-line file limit (566 lines). Helper functions and three panel sections are all in one file.
**Why it matters:** Increasingly hard to navigate and review as more features are added.
**Effort:** Medium (extract helpers to messengerHelpers.js; extract ThreadListPanel, ChatPanel, ClientProfilePanel components)
**Priority:** Low

---

## 2026-06-08 — messenger/page.js + portal/messages/page.js
**Type:** Shortcut
**What:** buildSegments, bubbleRadius, getDateLabel, and formatGroupTime are duplicated identically in both files.
**Why it matters:** A change to message grouping logic must be applied in two places — will drift over time.
**Effort:** Small (extract to src/utils/messengerHelpers.js and import in both)
**Priority:** Medium

---

## 2026-06-08 — messenger/page.js line 61 + portal/messages/page.js line 39
**Type:** Shortcut
**What:** Magic number 5 * 60 * 1000 (5-minute grouping window) is inline with no name.
**Why it matters:** A product decision about grouping threshold is invisible and hard to change.
**Effort:** Small (extract to MESSAGE_GROUP_WINDOW_MS constant at top of file or in messengerHelpers.js)
**Priority:** Low

---

## 2026-06-10 — server/src/middleware/auth.ts + server/src/modules/auth/auth.service.ts
**Type:** Shortcut
**What:** hashToken was duplicated — identical SHA-256 function defined privately in auth.ts and exported from auth.service.ts.
**Why it matters:** Algorithm divergence would silently break all session lookups.
**Effort:** Small
**Priority:** Medium
✅ RESOLVED 2026-06-10 — Removed private copy in auth.ts; now imports hashToken from auth.service.

---

## 2026-06-10 — server/src/modules/auth/auth.routes.ts
**Type:** Shortcut
**What:** GET /me had no authMiddleware — it called jwt.verify() directly without checking the user_sessions table. A revoked token could still read user profile data.
**Why it matters:** Phase 4 security guarantee was broken for the /me endpoint.
**Effort:** Small
**Priority:** High
✅ RESOLVED 2026-06-10 — Added authMiddleware to /me route; getMe now uses req.user from validated session.

---

## 2026-06-10 — server/user_sessions table
**Type:** Knowledge
**What:** The user_sessions table has no automatic cleanup. Revoked and expired rows accumulate forever without a scheduled job.
**Why it matters:** Table will grow unboundedly in production. Phase 7 (schedulers) adds scheduleSessionCleanup() — must run Phase 7 before production deploy.
**Effort:** Small (resolved when Phase 7 is implemented)
**Priority:** Medium
✅ RESOLVED 2026-06-10 — scheduleSessionCleanup() deletes sessions with revoked_at or expires_at older than 30 days, runs daily at 2 AM.

---

## 2026-06-10 — server/src/middleware/scheduler.ts
**Type:** Shortcut
**What:** scheduleFormDispatcher() updates pending forms one at a time in a loop — one DB round-trip per form.
**Why it matters:** Degrades under a large backlog of pending forms; each update is a separate query.
**Effort:** Small (replace loop with a single updateMany call when needed)
**Priority:** Low

---

## 2026-06-10 — messenger, clientPortal, nutrition, training controllers
**Type:** Knowledge
**What:** getIo() throws if called before initSocket(). Phase 9 integration tests that hit sendMessage or activatePlan will fail unless testServer.ts calls initSocket() with a mock http server, or getIo is mocked via jest.mock.
**Why it matters:** Any integration test covering these endpoints will crash with "Socket.io not initialised" until a test helper is wired up.
**Effort:** Small (add initSocket call in testServer.ts helpers during Phase 9)
**Priority:** Medium

---

## 2026-06-10 — server/src/config/swagger.ts
**Type:** Knowledge
**What:** The Swagger spec uses a .ts file glob (`./src/modules/**/*.routes.ts`) that works in development but resolves to nothing in a compiled production build (dist/) where only .js files exist.
**Why it matters:** /api-docs will render empty in production unless the glob is updated to point at .js files or the spec is pre-generated at build time.
**Effort:** Small (either switch glob to dist/src/modules/**/*.routes.js or add a build step that runs swagger-jsdoc CLI to output swagger.json)
**Priority:** Low

---

## 2026-06-10 — server/tests/helpers/setup.ts
**Type:** Knowledge
**What:** Global `beforeEach` in setup.ts calls `resetTestDb()` for every test in every suite, including pure unit tests that have no DB dependencies.
**Why it matters:** Unit tests are slower than necessary; if the test DB is unavailable, unit tests fail even though they never query the DB.
**Effort:** Small (move DB reset into integration test files directly, remove it from the global setup file)
**Priority:** Low

---

## 2026-06-10 — server/package.json
**Type:** Dependency
**What:** `ts-jest@^29.4.11` installed alongside `jest@^30.3.0` — peer dep mismatch (ts-jest v29 declares jest v29 as peer).
**Why it matters:** Tests pass today but future Jest 30-only APIs could hit the compatibility shim and produce unexpected failures.
**Effort:** Small (upgrade ts-jest to v30 once stable, or pin jest to ^29 until ts-jest v30 ships)
**Priority:** Medium

---

## 2026-06-10 — server/src/app.ts
**Type:** Knowledge
**What:** `totalRequests` counter in `/api/metrics` lives in-process memory and resets to zero on every server restart or deploy.
**Why it matters:** Metrics will silently undercount traffic after any redeploy — misleading in production where restarts are frequent.
**Effort:** Medium (replace with Redis counter or prometheus-client for persistent counters)
**Priority:** Low

---

## 2026-06-11 — server/tests (jest harness)
**Type:** Knowledge
**What:** Running multiple test suites in one `npm test` run crashes with "Jest worker ran out of memory"; suites only pass when run one at a time. Root cause is the global `resetTestDb()` setup (see setup.ts entry above) plus per-worker Prisma clients not being torn down.
**Why it matters:** `npm test` cannot produce a green full-suite run locally, so the Pre-Commit / Pre-Merge "all tests pass" gate can't be satisfied as written — reviewers fall back to running suites individually.
**Effort:** Medium (tear down Prisma per worker, or set `--workerIdleMemoryLimit`, and move DB reset out of global setup)
**Priority:** Medium

---

## 2026-06-11 — client/package.json (next 16.2.4)
**Type:** Dependency
**What:** `next@16.2.4` has known CVEs (high), fixed by a non-major bump to `next@16.2.9`. Several are "Middleware/Proxy bypass" issues — directly relevant since the subdomain feature will add a `proxy.ts`.
**Why it matters:** Proxy-bypass and cache-poisoning bugs could let requests skip tenant/auth handling once we rely on proxy for subdomain routing.
**Effort:** Small (npm install next@16.2.9, then re-run build + smoke test against the modified-Next conventions)
**Priority:** High
✅ RESOLVED 2026-06-11 — Upgraded to next@16.2.9. Build clean. HIGH CVEs cleared; 3 moderate remain in postcss via next-intl (fix requires breaking downgrade — not viable).

---

## 2026-06-11 — client/app/(client)/portal/layout.js
**Type:** Shortcut
**What:** Pre-existing `react-hooks/set-state-in-effect` error: `setLoading(false)` is called synchronously in the effect body (line ~17). Left untouched during the subdomain feature to avoid unrelated refactoring.
**Why it matters:** React 19 flags this as an error (cascading renders); will surface if/when ESLint is wired into CI or the build.
**Effort:** Small (derive initial loading from isLoginPage, or guard the set)
**Priority:** Low

---

## 2026-06-11 — client (deferred: subdomain root redirect)
**Type:** Knowledge
**What:** Bare workspace subdomain root (slug.fitforce.io/) shows the landing page instead of the portal. Planned fix is a `proxy.ts` rewrite to /portal, deferred until next@16.2.9 (see next security debt above).
**Why it matters:** Minor UX — clients who omit /portal see the marketing page. Blocked on the Next upgrade so we don't add a proxy on a proxy-bypass-vulnerable Next.
**Effort:** Small (add proxy.ts after upgrade; keep it cosmetic, never an auth gate)
**Priority:** Low

---

## 2026-06-11 — server/src/app.ts (helmet CSP)
**Type:** Shortcut
**What:** CSP directives hardcode production domains: connectSrc uses fitforce.io/*.fitforce.io, but frameAncestors uses fitforceapp.com/*.fitforceapp.com. Canonical domain CONFIRMED as fitforce.io, so frameAncestors is stale and should be fitforce.io/*.fitforce.io. Domains should derive from ROOT_DOMAIN.
**Why it matters:** frame-ancestors allowing fitforceapp.com (an unused domain) weakens clickjacking protection — it permits an unintended host to embed API responses. Hardcoding also drifts from the real domain over time.
**Effort:** Small (build CSP arrays from env.ROOT_DOMAIN; replace fitforceapp.com with fitforce.io)
**Priority:** Medium

---

## 2026-06-11 — Bug: packages page crashes on create (package_variations vs variations)
**Severity:** High
**Root Cause:** The packages API returned the Prisma relation as `package_variations`, but request bodies and the entire client use `variations`. The packages page iterates `pkg.variations`, so the first time a workspace had any package the response shape mismatch threw "pkg.variations is not iterable".
**How It Was Found:** Manual testing — creating the first package while smoke-testing the subdomain feature.
**Fix Applied:** Added `serializePackage`/`serializePackages` (packages.serializer.ts) and applied them at all four `packages.controller` response sites, so the relation is exposed as `variations`. API is now symmetric (variations in both request and response).
**Why It Was Not Caught Earlier:** Workspaces had zero packages, so the empty list never iterated; no integration test covered the create→list response shape.
**Prevention:**
  → New test added: yes (tests/unit/packages.serializer.test.ts)
  → New validation added: no
  → DEBT.md item added: this entry

---

## 2026-06-11 — deploy.sh + server/package.json
**Type:** Knowledge
**What:** PM2 runs `server/server.js` (JavaScript). The TypeScript server (`src/`) is not deployed — `deploy.sh` has no `npm run build` step, and `typescript` is a devDependency so `npm ci --omit=dev` cannot compile it. The TS rewrite is effectively dev-only until the deploy path is updated.
**Why it matters:** All new feature code in `src/` (auth refactor, session validation, RBAC, schedulers, Prisma controllers) is unreachable on staging and production. The old JavaScript server continues to serve all requests.
**Effort:** Small (add `npm install --include=dev && npm run build && npm prune --omit=dev` to deploy.sh; update PM2 ecosystem to point at `dist/server.js`)
**Priority:** High
✅ RESOLVED (confirmed 2026-07-15) — `deploy.sh` now builds the server (`npm run build`) before restarting PM2, and `pm2 describe fitforce-api` on the VPS confirms `script path: /home/fitforce/app/server/dist/server.js`. The compiled TypeScript server is what's actually live. Not clear exactly when this was fixed; left unmarked until verified during this session's Pre-Deploy check.

---

## 2026-06-11 — server/src/modules/auth/auth.controller.ts (switchWorkspace + JWT) + client/app/(coach)/layout.js
**Type:** Knowledge
**What:** Active workspace is a mutable claim baked into the JWT and stored in one shared `token` cookie; the URL slug is reconciled to match the token rather than the URL being the source of truth. Industry best practice for multi-tenant SaaS (Vercel/Linear/GitHub) is the inverse: the session authenticates the user + which workspaces they may access, and the active workspace is derived per request from the URL slug. Decision made 2026-06-11 to keep the current design for now.
**Why it matters:** Multi-tab correctness bug — because the cookie holds a single "active" workspace shared across tabs, switching workspace in tab B silently changes the active workspace for in-flight requests in tab A, even though tab A's URL still shows the old slug. The reconciliation effect in layout.js (line ~93) only fixes this on navigation, not for API calls already in flight. Low impact while coaches use one workspace at a time; bites once they genuinely juggle multiple workspaces.
**Effort:** Large (move active-workspace authority out of the JWT to per-request derivation from the URL slug; authorize membership of the slug's workspace on every protected endpoint; `switch-workspace` mostly disappears — switching becomes navigation)
**Priority:** Medium
**Mitigation in place:** `buildTokenForWorkspace` validates the user is a member before issuing a token for a workspace, so the current model is safe (no cross-tenant access) — just not multi-tab-correct.

---

## 2026-06-24 — server/src/modules/subscriptionPolicies/subscriptionPolicies.service.ts (resolveClientPackageId)
**Type:** Shortcut
**What:** A client is mapped to its package for per-package policy override resolution by matching `clients.current_package` (a package-variation *name* string) to `package_variations.name`. There is no FK from clients/transactions to packages.
**Why it matters:** If two variations share a name, or a variation is renamed/deleted, override resolution can match the wrong package or silently fall back to the global policy. Affects only the package-override feature, not the global policy.
**Effort:** Medium (add a `package_id` column to transactions and/or clients, backfill, and resolve by id)
**Priority:** Medium
✅ RESOLVED 2026-07-06 — Package Lifecycle project, Phase 0. Added `transactions.package_variation_id` / `clients.current_package_variation_id` FK columns (migration `029_package_variation_fk.js`), backfilled from the composed "Package — Variation" label (`scripts/backfill-package-variation-ids.ts`), and rewrote `resolveClientPackageId()` to read the FK directly — no name matching remains in the resolver. The backfill also surfaced that the *old* name-matching logic compared the composed label against the bare variation name and had never actually matched any real row (0/23 transactions, 0/19 clients on local data before the fix), meaning package-specific policy overrides likely never took effect in production either; see `docs/package-lifecycle-implementation-plan.md` §18.4 for the full writeup and the recommended production heads-up.

---

## 2026-06-24 — server/src/middleware/scheduler.ts (scheduleClientStatusSync)
**Type:** Shortcut
**What:** The daily client status-sync job recomputes status one client at a time (3 queries per client via computeClientStatus), instead of the bulk per-workspace query pattern used by clients.controller getClients.
**Why it matters:** Fine at current scale, but the per-client round-trips will degrade as client counts grow; it's a single-instance in-process cron with no horizontal-scale story.
**Effort:** Medium (batch per workspace; reuse a shared bulk status helper extracted from getClients)
**Priority:** Low

---

## 2026-07-07 — server/src/modules/forms, server/prisma (Forms Versioning follow-ups)
**Type:** Knowledge
**What:** Three items deliberately deferred during the Forms Versioning project (see `docs/forms-architecture-investigation.md`, `docs/forms-versioning-architecture-decision.md`, `docs/forms-versioning-implementation-plan.md`):
1. `notifications.entity_id` has no FK to anything (plain string). A `form_request` a notification points at can still be deleted (`cancelQueue`/`deleteRequest`, pending/scheduled only) leaving a dangling pointer — pre-existing, unrelated to this project, not introduced or fixed by it.
2. Form-level metadata (`title_en`, `form_type`, `post_action`) is deliberately NOT versioned per the ADR — only the question set is. `post_action` is already denormalized onto `form_requests` at creation time (unaffected by later edits); `form_type`/`title_en` are not. If this ever becomes a real coach complaint (a historical submission showing the *current* form title/type instead of what it was at submission time), the fix is an independent, small addition (denormalize onto `form_requests` the same way `post_action` already is) — not a reopening of the versioning architecture.
3. The Phase 1 backfill's "when was version 1 sealed" timestamp for pre-existing forms is best-effort (earliest `form_requests.requested_at`, or left unsealed if the form had none) — pre-migration provenance is inherently approximate, since multiple silent edits may already have blurred what "version 1" meant for old data. This is a one-time cutover limitation, not an ongoing gap.
**Why it matters:** None of these block correctness of the shipped feature; they're follow-up candidates if product priorities surface them.
**Effort:** Small each
**Priority:** Low

---

## 2026-07-07 — server/prisma (pre-existing unindexed FKs, out of Forms Versioning's scope)
**Type:** Shortcut
**What:** `forms.workspace_id`, `form_requests.workspace_id`/`client_id`, and `check_in_schedules.workspace_id` are FK columns with no index. Discovered during the Forms Versioning Release-Readiness Review's FK-indexing audit, alongside (now-fixed, migration 041) unindexed Forms-Versioning-owned columns — these four predate the project and were never touched by any of its migrations, so they were deliberately left alone to keep migration 041 scoped to what the project actually introduced or modified.
**Why it matters:** Same category of risk as the ones just fixed — tenant-scoped queries filtering by `workspace_id` on these tables do a sequential scan rather than an index scan as row counts grow.
**Effort:** Small (a single additive migration, same shape as 041)
**Priority:** Low-Medium

## 2026-07-07 — server/src/modules/clients/clients.controller.ts (buildTransformationPayload)
**Type:** Shortcut → ✅ RESOLVED 2026-07-07
**What:** `buildTransformationPayload` (backs both the coach's client-transformation view and the client portal's progress page) only included `form_requests` with `status: 'submitted'` — the moment a coach reviewed a check-in/assessment (`status` → `'reviewed'`), it silently dropped out of progress charts and metric history. Pre-existing, predates Forms Versioning (this function's JOIN target changed in Phase 3; this filter did not) — found by Forms Versioning's Release-Readiness Review end-to-end lifecycle test (`tests/integration/formsVersioningLifecycle.test.ts`), which was the first test to exercise "submit → review → check the chart" in sequence.
**Why it matters:** Every reviewed submission's data point was invisible to the exact people who needed to see it (the coach tracking progress, the client checking their own history) — arguably the single most product-visible bug found during this whole project.
**Effort:** Small — one-line filter change (`status: { in: ['submitted', 'reviewed'] } }`)
**Priority:** High
✅ RESOLVED 2026-07-07 — fixed in the same commit as the Forms Versioning Release-Readiness Review pass.

---

## 2026-07-12 — Metric Management UI (deferred Phase 6 of Question→Metric/Attachment/Save-Workflow work)
**Type:** Shortcut (deliberately deferred, not a bug)
**What:** "Track as Metric" (server/src/modules/forms/forms.controller.ts's `trackQuestionAsMetric`) has no corresponding "untrack" action — once a question is linked to a metric and its history backfilled, reversing it requires a manual DB update. There's also no UI for renaming/archiving a metric or jumping from a metric back to its originating question, even though the underlying CRUD (`metrics.controller.ts`'s `updateMetric`/`deleteMetric`) and the reverse FK (`form_version_questions.metric_id`) already support it.
**Why it matters:** A coach who tracks the wrong question as a metric can't cleanly undo it from the UI. Low risk in practice — the preview-count confirmation step is the safety gate before tracking — but worth closing before "Track as Metric" sees heavy use.
**Effort:** Medium — one new `untrackMetric` endpoint (clear `metric_id`, decide whether to leave backfilled `form_responses.metric_id` in place or revert it) + a small `GET /metrics/:id/questions` endpoint + a metrics-management UI section.
**Priority:** Low

---

## 2026-07-15 — client/lib/coachSlug.js (buildPortalUrlFromParts)
**Type:** Knowledge — failing test, pre-existing, not caused by any change in this session
**What:** `buildPortalUrlFromParts` returns `https://pola.fitforce.io` but its test (`lib/coachSlug.test.js`) expects `https://pola.fitforce.io/portal`. Either the function is missing a `/portal` suffix it should produce, or the test's expectation is stale from a routing change. Last touched by commit `75032ac` (fitforce.app domain parity work), predates this session's secret-rotation/Pre-Deploy work.
**Why it matters:** `npm test` in `client/` fails (2/25 tests), blocking a clean "tests green" gate on every deploy until resolved. Unclear whether portal links built by `buildPortalUrl`/`buildPortalUrlFromParts` are missing a required `/portal` path segment in production — worth confirming this isn't a live link-building bug, not just a stale test.
**Effort:** S
**Priority:** M — not blocking this deploy (unrelated to what's shipping), but should be resolved soon since it currently masks the Pre-Deploy tests-green gate.

---

## 2026-07-12 — Mobile Forms (no coach-side response viewer)
**Type:** Shortcut (pre-existing, confirmed during the Attachment question type work)
**What:** The Flutter app has no coach-facing surface for viewing submitted form answers — `forms_page.dart` only lists/manages requests. This meant the Attachment question type's category-aware preview (image inline / PDF / file chip) built for the web Coach Portal (Phase 3/5) has no mobile equivalent to extend, since there's nothing there to begin with.
**Why it matters:** A coach using the mobile app has no way to review a client's check-in/assessment answers, attachments included — they must switch to the web app.
**Effort:** Large — a new mobile page/feature, not a small addition.
**Priority:** Low (matches the existing product gap; not a regression introduced by this work)

---

## 2026-07-23 — server/.env.test database (fitforce_x_test) has no migration history and pre-existing FK drift
**Type:** Knowledge
**What:** Adding the `insight_prompts.repeat_interval_days` column (this session's Founder Prompts recurring-pulse feature) required a migration on the dev DB, which applied cleanly via `prisma migrate deploy`. The same command against the test DB failed with P3005 ("schema is not empty") — its `_prisma_migrations` history table was never initialized, so Prisma can't tell what's already applied. Falling back to `prisma db push` against the test DB also failed, independently, on a pre-existing FK violation: orphaned `check_in_schedules` rows referencing missing `clients`. Worked around by hand-patching just the one new column directly via `pg` against `TEST_DATABASE_URL` — the test suite passes, but the test DB's schema history is unmanaged.
**Why it matters:** Every future migration will hit the same P3005 wall on the test DB until it's baselined (`prisma migrate resolve --applied <migration>` for the history, plus cleaning the orphaned `check_in_schedules` rows so `db push`/`migrate deploy` can run cleanly). Until then, schema changes require the same manual-patch workaround every time, which is easy to forget and silently drifts the test DB from `schema.prisma`.
**Effort:** Small–Medium (delete/fix orphaned `check_in_schedules` rows, then `prisma migrate resolve --applied` for each of the 3 existing migrations to establish history, or re-seed the test DB from scratch)
**Priority:** Medium

---

## 2026-07-15 — Recurring class of bug: schema.prisma edited without a committed migration
**Type:** Process gap (root cause behind three separate incidents: 043/044, 045, and 046)
**What:** At least three times now, a column got added to `schema.prisma` and the app code started writing to it, without a `server/migrations/*.js` file ever being committed for it. Locally the bug is invisible because dev databases pick the column up via an out-of-band `prisma db push`/`db pull`; production only runs committed migrations (`npm run migrate`), so it 500s on the first write to the missing column. Migration 046 (`form_responses.metric_id`) is the latest instance — client-portal form submission was 500ing in production with `The column metric_id does not exist in the current database` until this migration shipped.
**Why it matters:** This is silent until a real user hits the write path in production — nothing in CI or local dev catches it, because `schema.prisma` and the DB agree locally even when the migration history doesn't.
**Effort:** Small — a CI/pre-deploy check that runs `prisma migrate diff --from-migrations server/migrations --to-schema-datamodel server/prisma/schema.prisma` (or applies all committed migrations to a scratch DB and diffs against `schema.prisma`) and fails the build on drift.
**Priority:** High — cheap to add, and each incidence so far has meant a real production outage on a live write path before anyone noticed.

---

## 2026-07-23 — deploy.sh built Next.js in-place under the live process ✅ RESOLVED 2026-07-23
**Type:** Shortcut
**What:** `deploy.sh` ran `npm run build` directly into `client/.next` while `pm2`'s `fitforce-web` (`next start`) was still serving traffic from that same directory. Turbopack/webpack rewrite content-hashed chunk filenames on every build, so any SSR request landing mid-build looked up a chunk the build had just deleted or renamed, throwing `Error [ChunkLoadError]` / `MODULE_NOT_FOUND` as an **unhandled rejection** — the request never got a response, so affected users saw an infinite loading spinner / blank page (not a clean error), reproducible for anyone hitting the site during that window regardless of browser/network/device. Confirmed in `web-error-1.log` across three separate incidents (2026-07-21 10:24, 2026-07-22 21:48–22:05) and matched a client-reported blank-page incident.
**Why it matters:** Every deploy had a live window (build duration, easily 30s+) where any client-portal page load could hang forever. No error surfaced to monitoring because the process itself never crashed — it just failed to respond to the specific in-flight requests.
**Fix:** Added `distDir: process.env.NEXT_DIST_DIR || '.next'` to `client/next.config.mjs`. `deploy.sh` now builds into `.next-staging` (untouched by the live process), then atomically swaps it into `.next` via `mv` only after the build completes successfully, before restarting pm2.
**Effort:** Small
**Priority:** High

---

## 2026-07-28 — server (Puppeteer PDF export not covered by Jest for real rendering)
**Type:** Dependency
**What:** `puppeteer` (added for the PDF export feature) ships as a pure-ESM package with no CJS build. Jest's module runtime (`ts-jest`, CJS target) routes even a lazy `await import('puppeteer')` through the same transform pipeline used for `require()`, which can't parse puppeteer's `export * from ...` syntax — confirmed by isolating a standalone `renderHtmlToPdf()` call in a throwaway test, which hit the identical parse error. Applies equally to the PDF Settings live-preview endpoint (`POST /pdf-export/settings/preview`), added later on the same renderer. `tests/integration/pdfExport.test.ts` covers everything that doesn't reach the actual render call (auth, permission, validation, tenant isolation, settings CRUD); the render call itself is only verified manually via `server/src/scripts/smoke-test-pdf-export.ts` and `smoke-test-pdf-preview.ts` against real dev-DB data.
**Why it matters:** A regression that breaks HTML->PDF rendering specifically (a broken template, a Puppeteer API change, a `page.pdf()` option error) would not be caught by `npm test` — only by re-running the manual smoke script.
**Effort:** Medium — either move to `puppeteer-core` + a system Chromium (may not fix the ESM issue, `puppeteer-core` should be checked separately) or add Jest ESM support (`--experimental-vm-modules` + config changes), which risks affecting the whole suite and needs its own careful rollout.
**Priority:** Medium

## 2026-07-28 — server (Chromium system libs not yet confirmed on the deploy VPS)
**Type:** Shortcut
**What:** `deploy.sh` targets a bare VPS via PM2 (no Docker). Puppeteer's bundled Chromium needs shared libs (`libnss3`, `libatk1.0-0`, `libgbm1`, etc.) installed on that VPS — not yet verified on the actual production host, only confirmed working in local dev.
**Why it matters:** The PDF export feature will 500 in production on first use if those libs aren't present, even though it works locally.
**Effort:** Small — `sudo apt-get install` the required libs once, then smoke-test a real export against the deployed instance before announcing the feature as live.
**Update 2026-08-12:** This was the confirmed root cause of a real "PDF export fails" bug report (compounded by two independent error-swallowing bugs — a bare frontend `catch {}` and the backend's always-generic 500 body — that made the real Chromium-launch failure invisible; both now log/surface the real status+message). `deploy.sh` now runs a non-fatal Puppeteer launch check after migrations and prints the exact `apt-get install` command if it fails, so this surfaces loudly on the next deploy instead of silently failing on the coach's first PDF export. Not marked ✅ RESOLVED — deliberately left as a manual step (installing system packages during an unattended deploy is a separate, riskier decision) until someone actually runs it against the production VPS and confirms the check passes.

---

## 2026-07-29 — Three coach-reported bugs (clients package filter, messenger client list, plans-queue filter menu) ✅ RESOLVED 2026-07-29
**Type:** Shortcut (root causes, all fixed same day)
**What:** Three separate reports from the fitsavior-com workspace, all root-caused and fixed:
1. Clients page package filter showed extra/renamed variations beyond the Packages module's actual 4 — it built its option list from `distinct(clients.current_package)`, a denormalized text snapshot stamped at creation/transaction time that never updates after a package/variation rename. Fixed by sourcing filter options from the live `packages`/`package_variations` list and matching client rows by `current_package_variation_id` (the FK) instead of the label string. `mapClient()` now also returns `current_package_variation_id`.
2. Messenger showed far fewer clients (4) than the clients page's "Active" filter (23), and the messenger/dashboard "Active"/"Expired" counts disagreed with the clients page generally. Two compounding causes: (a) `messenger.controller.ts`'s `getThreads` inner-joined `threads → clients`, silently excluding any client who had never been messaged — same query also fed the package filter dropdown, so it was thin too; (b) messenger and the dashboard both read the raw `clients.subscription_status` column, which is only a once-daily snapshot written by the scheduler for change-detection (see `middleware/scheduler.ts`) — the clients page has always computed status live from transactions/freezes/plan-activation instead. Fixed by rewriting `getThreads` to `LEFT JOIN` from `clients` (so a client with no conversation yet still appears, with `id: null` until the coach sends a first message — the messenger frontend lazily creates the thread at that point) and adding a shared `computeStatusesForClients` helper (`server/src/lib/clientSubscriptionStatus.ts`), now used by `clients.controller.ts`, `messenger.controller.ts`, and `dashboard.controller.ts` so the three can't drift apart again.
3. On the plans-queue page, the "Other Filters" dropdown (and the per-column pinned filter popovers) rendered visually behind the table's pinned `stickyEnd` "Actions" column. Both used `z-20`; ties break by DOM order, and the table (rendered after the toolbar) won. Fixed by raising the toolbar dropdowns to `z-50`/`z-60` in `DataTable.js` — fixes the bug class for any current or future table using `stickyEnd` columns, not just plans-queue.
**Why it matters:** (1) and (2) were data-correctness bugs a coach could act on incorrectly (e.g. broadcasting to what looked like "all active clients" but was actually a small subset); (3) blocked a UI feature outright.
**Follow-up not yet fixed:** `clients.current_package` (the same stale text snapshot from bug 1) is also read directly by `clientPortal.controller.ts` and `forms.controller.ts`, and `subscriptionPolicies.service.ts`'s `resolveClientPackageId` matches package overrides by this same name string (see the 2026-06-24 entry above) — none of these were touched by today's fix and remain the same class of risk if a package/variation is renamed.
**Effort:** Medium (already spent) — follow-up above is Small–Medium per call site.
**Priority:** High (resolved) / Medium (follow-up)
**Priority:** High (blocks this feature from being production-ready, not just a nice-to-have)

---

## 2026-08-03 — LoadPlanModal / workspace-library endpoints (fetch-everything-every-open, no server-side filtering)
**Type:** Shortcut
**What:** Coaches reported the "Load Plan" picker (`client/app/components/LoadPlanModal.js`) taking a long time to open. Root cause: `getWorkspaceLibrary` (`nutrition.controller.ts` and `training.controller.ts`) is a nested-LATERAL query that recomputes real macros/day-exercise-set counts for *every* plan in the whole workspace on *every* modal open, and the frontend then does all search/filter/pagination client-side over that full payload — nothing is server-side paginated or filtered by search/creator/client/macro-range. The immediate cause (missing indexes on every FK the nutrition query joins through — `nutrition_plans.workspace_id`/`client_id`, `nutrition_cycles.plan_id`, `nutrition_meals.cycle_id`, `nutrition_meal_items.meal_id`/`food_item_id`/`original_food_item_id`) was fixed today via migration `073_nutrition_fk_indexes.js` (training's equivalent FKs were already indexed, which is why only the nutrition picker was reported as slow). That fix should resolve today's complaint, but the "compute the entire workspace library on every open" pattern itself doesn't scale indefinitely — a workspace with a few hundred clients × several plans each will eventually feel slow again even with the missing indexes fixed.
**Why it matters:** As a workspace's plan history grows, this endpoint's cost grows with total plan/cycle/meal count for the *whole workspace*, not with what's actually displayed (10 plans per page after client-side pagination). Eventually this becomes slow again regardless of indexing.
**Effort:** Large — move search/creator/client/macro-range filtering and pagination into the query (`WHERE`/`LIMIT`/`OFFSET` server-side, debounced requests from `LoadPlanModal.js`), likely also worth caching or precomputing cycle-level macro aggregates instead of recomputing from meal items on every read.
**Priority:** Medium — not urgent post-index-fix, but worth planning before the next workspace-scale complaint.

---

## 2026-08-05 — server/src/modules/pdfExport (summary-page tables still unbounded)
**Type:** Shortcut
**What:** Fixed the reported bug where a training day's (or nutrition cycle's) exercise/meal *content* pages would silently stretch a `.page` div past one physical page when `max_exercises_per_page`/`max_meals_per_page` was `0` ("no limit") — Chromium's native print pagination would then fragment that div across extra physical pages with no background (cut off to white) and no top padding on the continuation. Fixed via real Puppeteer-measured auto-chunking (`templates/pagination.ts`'s `chunkByHeight`, wired into `trainingPlan.ts`/`nutritionPlan.ts`). That fix does **not** cover `renderDaySummaryPage`/`renderPlanSummaryPage` (training) or `renderCycleSummaryPage`/`renderPlanSummaryPage` (nutrition) — each is still exactly one `<div class="page">` with a table that has zero chunking logic. A plan with enough days/exercises (or cycles/meals) that one of *those* tables alone overflows a page would hit the identical background/padding bug, unfixed.
**Why it matters:** Same bug shape, just triggered by row count instead of exercise/meal count — would resurface as a "new" bug report on a large enough plan before anyone connects it to this fix.
**Effort:** Medium — the same `measureBlockHeights`/`chunkByHeight` machinery this fix introduced could be extended to `<tr>`-level chunking for these four summary tables; row heights are more uniform (no thumbnails/notes/badges) than exercise/meal blocks, so a simpler static per-row-height estimate might even suffice here without a full measurement pass.
**Priority:** Low — requires an unusually large plan to trigger; not reported yet.
**Update 2026-08-18:** A coach reported exported PDFs still coming out with mostly-blank pages after the header-height fix above (`aa9c8cb`). Traced to two bugs in `measureBlockHeights` (`lib/pdfRenderer.ts`) itself, both now fixed: (1) `offsetTop`/`scrollHeight` are always in CSS pixels, but every caller treats the returned numbers as points — every measured block came out ~1.33x (96/72) taller than it really is, so the chunking budget looked smaller than the physical page actually had room for and packed roughly 25% fewer exercises/meals per page than truly fit; (2) `renderFooter()`'s `.footer` is `position: absolute`, which takes it out of normal flow entirely, so the offsetTop-delta technique always measured it as exactly 0pt regardless of its real size — the header-height fix's footer term was silently a no-op the whole time. Fixed by converting every measured height px→pt (`pagination.ts`'s new `pxToPt`) and by measuring `.footer` via `getBoundingClientRect()` instead of the offsetTop delta. Verified by rendering a synthetic multi-exercise plan before/after: an 8-exercise day went from 4 chunks (2 exercises each, most of every page blank) to 3 (3/3/2). No unit test for `measureBlockHeights` itself — see the 2026-07-28 Puppeteer/Jest entry above for why; `pagination.pxToPt` has a pure unit test.

---

## 2026-08-06 — plans/plan_variations/addons/plan_period_links (payment_link columns vestigial after Paymob swap)
**Type:** Shortcut
**What:** Swapping the payment gateway from Fawaterak to Paymob (`server/src/lib/paymob.ts`) means checkout now creates a real server-side order for the computed amount instead of resolving a static admin-configured link. `plans.payment_link`, `plan_variations.payment_link`, `addons.payment_link`, and the whole `plan_period_links` table (period-specific links, already flagged unused pre-swap per `docs/billing-architecture-audit.md` F-06) are no longer read anywhere. Only the admin UI inputs that edited them were removed (`client/app/(admin)/admin/plans/page.js`) — the columns/table themselves were left in place rather than dropped in the same migration, to keep the gateway-swap migration (`server/migrations/084_paymob_gateway_columns.js`) focused.
**Why it matters:** Dead columns/table are harmless but misleading to a future reader who doesn't know they're vestigial.
**Effort:** Small — a follow-up migration to drop the columns + table once nobody needs the old data for reference.
**Priority:** Low

## 2026-08-06 — server/src/lib/paymob.ts (HMAC field order / transaction-inquiry shape unverified against live Paymob)
**Type:** Knowledge
**What:** `verifyWebhookHmac`'s ordered-field-concatenation list and `getTransactionStatus`'s order-inquiry endpoint shape were written from Paymob's Accept API as documented at integration time — no live Paymob credentials exist yet to test against (both `.env` and `.env.example` carry empty `PAYMOB_*` placeholders). Both are flagged in-file with a comment to re-verify against Paymob's current docs (https://developers.paymob.com/egypt) before going live.
**Why it matters:** A wrong HMAC field order silently breaks webhook signature verification — every real Paymob webhook would fail the check and get rejected (safe-but-broken: payments would only confirm via the slower `payment-status` poll fallback, never instantly via webhook). A wrong inquiry endpoint just fails polling gracefully (falls back to the webhook), lower risk.
**Effort:** Small — once a Paymob sandbox account exists, send one real test transaction and confirm the computed HMAC matches Paymob's, and confirm the inquiry call returns the expected shape.
**Priority:** High — block relying on card/wallet checkout in production until verified against a real Paymob webhook payload.

---

## 2026-08-23 — mobile/lib/features/training (history pages duplicate `_n`/`_fieldLabel`)
**Type:** Shortcut
**What:** `history_page.dart` and `history_detail_page.dart` each define their own local `_n()`, and `history_detail_page.dart` also duplicates `_fieldLabel()` from `training_page.dart`/`exercise_log_card.dart` verbatim, found during the pre-deploy review of this session's mobile parity work.
**Why it matters:** Same "extract on the third copy" rule this session already applied to amount formatting (see `shared/utils/format_amount.dart`) — these are the next candidates for drift.
**Effort:** Small — pull both into `shared/utils/`.
**Priority:** Low

## 2026-08-23 — mobile/lib/features/training/widgets/exercise_log_card.dart (misleading param name)
**Type:** Documentation
**What:** `weightFocusNode` no longer always targets the weight field — for `time_based` exercises it targets whichever field renders first.
**Why it matters:** Misleading to a future reader; harmless today.
**Effort:** Small — rename next time the file is touched.
**Priority:** Low

## 2026-08-23 — mobile/lib/features/profile/subscription_page.dart (day-count truncates instead of rounds)
**Type:** Shortcut
**What:** The progress bar's `totalDays`/`daysRemaining` use `.inDays` (truncating) where web uses `Math.round()`. Only affects the progress bar's displayed day count, not access control.
**Why it matters:** A DST-only edge case; cosmetic only.
**Effort:** Small
**Priority:** Low

## 2026-09-17 — client/app/components/MessageComposer.js (voice note filename doesn't match recorded codec)
**Type:** Shortcut
**What:** `handleStopRecording` (MessageComposer.js:92) always names the recorded blob `"voice-message.webm"`, regardless of the codec `useVoiceRecorder` actually used. On Safari/iOS, `MediaRecorder` falls back to a non-webm container (typically fragmented MP4), so the uploaded file is a `.webm`-named MP4. Found while fixing the client-portal voice-note playback bug (fix/client-portal-voice-notes) — that fix made the server trust the browser-declared `mimetype` for the S3 Content-Type instead of sniffing, which is why the wrong extension no longer breaks playback, but the filename itself is still misleading (e.g. in downloaded-file names).
**Why it matters:** Cosmetic/metadata-only today (playback now relies on `attachment_mime`, not the extension), but a future feature that trusts the filename extension (e.g. a "save as" download, an external integration, an admin export) would mislabel Safari-recorded voice notes.
**Effort:** Small — derive the extension from `recorder.mimeType` in `useVoiceRecorder.js`'s `stop()` result instead of hardcoding it in the composer.
**Priority:** Low

---

## 2026-09-22 — server/src/modules/paymentMethods/paymentMethods.routes.ts (same over-scoped GET gate as packages, not fixed)
**Type:** Shortcut
**What:** Found while fixing "packages don't show up for Team Member users" (`GET /api/packages` was gated on `finance.read` alone, which only `owner`/`receptionist` have by default — see `packages.routes.ts`, now fixed via `requireAnyPermission([['finance','read'],['clients','read']])`). `paymentMethods.routes.ts` has the identical blanket `requirePermission('finance', action)` gate on GET, and `client/app/(coach)/[workspaceSlug]/clients/page.js` fetches both `/api/packages` and `/api/payment-methods` in the same `Promise.all` (used to populate the package/payment-method pickers when creating or editing a client). For `manager`/`trainer`/`nutritionist`/`viewer` roles, `GET /api/payment-methods` still 403s today, which still rejects that `Promise.all` and blanks the entire Clients page (clients list, packages, payment methods, forms all fail to render) for those roles — a more severe, but differently-shaped, symptom than the packages bug. Left unfixed deliberately: payment methods (unlike packages) sit squarely in Finance and changing who can read them is a real access-control decision, not a mechanical mirror of the packages fix.
**Why it matters:** Same class of bug (over-restrictive default RBAC blocking a legitimately cross-module read), with a worse blast radius (whole page, not one list) — likely to surface as its own "clients page is empty for X role" report.
**Effort:** Small — same shape as the packages fix, `requireAnyPermission([['finance','read'],['clients','read']])` on GET only, once someone confirms payment-method names/details aren't meant to be finance-restricted from clients.read roles.
**Priority:** Medium

---

## 2026-09-22 — server/migrations (043–091 missing from this branch, DB already has them)
**Type:** Knowledge
**What:** Found while adding an index migration for the messenger performance fix. This checkout's `server/migrations/` only has files through `042_split_checkin_forms_by_plan_type.js` (matches `git log`, last touched by commit `369fa4d`), but the shared `.env.test` database's `pgmigrations` tracking table already has `043_form_version_questions_lineage` through `091_pdf_branding_profiles` recorded as run — 49 migration files that don't exist anywhere in this branch's git history. `node-pg-migrate up` refuses to run anything new because its `checkOrder` check requires the Nth file on disk to positionally match the Nth migration ever run; it can't, since the files are missing. My new migration is numbered `092_messenger_missing_indexes.js` (validated by applying its SQL directly and rolling it back — see the messenger performance fix report) to avoid colliding with that already-run range, but it cannot actually be executed via `npm run migrate` in this environment until the drift is resolved.
**Why it matters:** This isn't cosmetic — either this branch is missing 49 commits' worth of real schema history (meaning the Prisma client/types here could already be stale relative to the live DB), or the shared test DB was pointed at a snapshot from a different, more-advanced branch. Either way, nobody can run a clean migration against this DB from `dev` right now, and it's worth confirming before it surprises someone in CI or on a fresh clone.
**Effort:** Medium — first confirm which branch actually has 043–091 (or whether they were squashed/renamed) and reconcile; then `092_messenger_missing_indexes.js` can be renumbered into its correct place if needed.
**Priority:** High

---

## 2026-09-22 — server/src/modules/messenger, client messenger page (deferred messenger perf follow-ups)
**Type:** Shortcut
**What:** Two structural causes behind "the messenger is slow" were diagnosed but deliberately not built, to keep the bug fix scoped (see the messenger performance fix report for the fixes that *were* shipped — composite indexes + pausing the poll on a hidden tab):
1. `getMessages` (`messenger.controller.ts`) has no `take`/pagination — it fetches a thread's *entire* message history on every open AND every 5s poll of an open thread. Fine today at low message counts, but unbounded growth is a real time bomb for long-running client relationships. The proper fix is a paginated/"load earlier" contract plus matching infinite-scroll UI in `messenger/page.js` — there's currently no scroll-triggered loading affordance at all, so this is a UI feature, not a one-line change.
2. ✅ RESOLVED 2026-10-13 — The coach messenger page polled every 5s for both the thread list and the open thread's messages, but `socket.io-client` wasn't a dependency anywhere in this repo — the server's Socket.IO infra (`lib/socket.ts`, `lib/events.ts`) already authenticated the same cookie, joined `workspace:${workspaceId}` on connect, and already emitted `new_message` on every send/broadcast (`messenger.controller.ts`'s `recordEvent(...).realtime`), but nothing on the coach web client listened for it. Fixed: added `socket.io-client` (`client/lib/socket.js` connection singleton), wired `messenger/page.js` to refetch threads/the open thread immediately on `new_message`/`connect` (debounced for broadcast bursts), dropped the poll to a 30s safety net. Verified via a real socket.io-client integration test (`messengerRealtime.test.ts` — delivery + cross-workspace isolation) and a live Playwright browser run: a message sent via the API appeared in the open thread's DOM in 0.31s (previously up to 5s).
**Why it matters:** (1) bounds a query that will only get slower as real conversations accumulate; (2) was the single biggest lever for messenger responsiveness — now shipped.
**Effort:** Medium-Large for (1) — real UI/feature work (pagination UI), not safe to bundle into a "fix the bug" pass. (2) took about a day once scoped: existing backend plumbing meant no server changes were needed.
**Priority:** High (1) / Resolved (2)

---

## 2026-09-22 — server/tests (full suite exhausts local Postgres max_connections at 43 suites)
**Type:** Shortcut (pre-existing, newly exposed)
**What:** Found while verifying the `main` → `dev` merge. `npx jest --runInBand` against the full suite fails 5-16 tests per run, in a **different** set of suites each time (`pdfExport`, `foodDiary`, `insightsPhase3And4`, `clientPortalWorkoutLogPrevious`, `metaConversions`, `auth` have all shown up in one run or another) — all with the identical root error `PrismaClientInitializationError: Too many database connections opened: FATAL: sorry, too many clients already` against the local test Postgres (`max_connections=100`). Every run also prints "Jest did not exit one second after the test run has completed... asynchronous operations that weren't stopped" — present even pre-merge at the old ~22-suite count, just not severe enough to hit the connection ceiling. Merging `main`'s test suite into `dev` roughly doubled the suite count to 43, which pushed cumulative unreleased connections (each file's own `testPrisma`/`Pool` in `tests/helpers/testDb.ts`, `afterAll`'s `closeTestDb()` apparently not fully releasing before the next file starts under `--runInBand`) past 100.
**Why it matters:** Not a correctness regression — confirmed by rerunning twice: a different random subset of suites fails each time, and neither of the two bug fixes in this session (nor their new tests) has ever appeared in a failure list. But it means `npm test` is now genuinely flaky (not just slow) locally and probably in CI, which will erode trust in the suite and hide real regressions in the noise.
**Effort:** Medium — likely fixes: raise local/CI `max_connections`, or (better) share a single `testPrisma`/`Pool` across the whole run instead of one per file, or explicitly close connections in a global `afterAll` with a longer grace period before the next file starts.
**Priority:** Medium-High — will only get worse as more tests are added; worth fixing before it starts intermittently failing CI on unrelated PRs.

---

## 2026-09-22 — server/migrations (089/090 also missing from main, not just dev)
**Type:** Knowledge
**What:** Follow-up to the 043-091 drift entry above. After merging `main` into `dev`, `092_messenger_missing_indexes.js` is still not the true next migration — `089_operations_dashboard.js` and `090_per_form_sla.js` are missing from **both** branches' history, even though the shared test DB's `pgmigrations` table has them recorded as run. Traced `089`'s commit (`f9b2baf feat: operations dashboard — SLA tracking, plans queue, thread assignment`) to the unmerged branch `fix/signup-orphan-user-takeover` — it was never merged into `main` either, but whatever database that branch was tested against picked up the migration.
**Why it matters:** Smaller-scope version of the same problem (2 files, not 49), but confirms it's an ongoing process gap, not a one-time accident — work is getting applied to a shared database from branches that never land in trunk.
**Effort:** Small once someone confirms `089`/`090`'s real content (check `fix/signup-orphan-user-takeover` and any other stale branches for matching migration files) and decides whether that branch's other work should also be merged.
**Priority:** Medium

---

## 2026-10-02 — Fawaterak gateway (unverified against a live account)
**Type:** Knowledge
**What:** `server/src/lib/fawaterak.ts` was written from Fawaterak's public v2 docs and unit-tested with mocked `fetch` only. Not yet exercised against the staging account: the exact `payLoad` echo shape in webhooks, which webhook types carry a `hashKey`, the `getInvoiceData` `paid` field, the production base URL, and wallet (Meeza) response fields. Add-on purchases (`create-addon-invoice`) support all gateway methods server-side, but the subscription UI still sends add-ons as manual-only.
**Why it matters:** A wrong assumption here fails closed (webhook rejected, payment stays `pending`) rather than granting access, but would block gateway payments until fixed.
**Effort:** Small — run the staging test checklist, adjust field names.
**Priority:** High — until verified, keep `PAYMENT_GATEWAY` on staging credentials only.

---

## 2026-10-06 — Trial → same-variation purchase stacks the remaining trial days
**Type:** Knowledge
**What:** A coach on the OneForce trial who buys the *same* OneForce variation is treated as a plain renewal (`isRenewal`, billing.controller.ts), so `applyPayment` sets `expires_at = GREATEST(NOW(), expires_at) + duration` — the unused trial days are added on top of the paid month. Switching to a *different* variation starts a fresh cycle instead (no stacking). Separately, the self-serve credit calculation now skips trialing subscriptions (fixed 2026-10-06: it credited unpaid trial "value" against the new price and could produce a 0 EGP invoice, which Fawaterak rejects).
**Why it matters:** The stacking may or may not be intended (a trial bonus); the inconsistency between same-variation and different-variation purchases is the part worth a deliberate decision.
**Effort:** Small once the intended behavior is decided.
**Priority:** Low-Medium

---

## 2026-10-06 — Payments pre-deploy review: known, unfixed items
**Type:** Risk (all low severity, found during the Fawaterak pre-deploy review)
**What / why it matters / effort:**
1. **Client-limit race** (`clients.controller.ts::createClient`): `checkClientLimit` and the insert are separate statements, so two simultaneous creates at limit-1 can both pass and exceed a plan cap by one. Fix: do the count + insert in one transaction with a row lock on the workspace subscription. Effort S–M.
2. **Zero-amount invoices:** a non-trial tier change where the unused credit ≥ the new price yields `finalAmount = 0` (`createInvoice`). Gateways reject it (clean 400 now) and the manual path creates a 0 EGP pending row. Needs a product decision (activate immediately vs. require a minimum charge). Effort S.
3. **Fawaterak wallet reason unknown:** two earlier wallet attempts were marked `failed` by Fawaterak with no reason exposed by their API. The webhook handler now confirms outcomes through their API, but the failure *reason* is only visible in their portal. Re-test wallet before enabling it for real coaches. Effort S.
4. **Success/failure pages are English-only** (`billing/success`, `billing/failure`), unlike the rest of the checkout. Effort S.
**Priority:** Low–Medium.

---

## 2026-10-13 — client/app/.../messenger/page.js (thread list had no virtualization) ✅ RESOLVED 2026-10-13
**Type:** Shortcut → fixed
**What:** Reported as "page launching is still slow" + "hovering the chat list is slow" on a real workspace with 3,000+ conversations (my.fitforce.app/belghamdi/messenger). Root cause wasn't data being "loaded together" as suspected (per-thread message history was already lazy, confirmed) — it was that `getThreads` returns one row per *client* in the workspace, not per conversation (see `eb38e63`, unrelated prior fix for a different bug), and the frontend rendered every row as a real DOM node via HeroUI's `ListBox` with zero virtualization (confirmed: no virtualization prop in its types). Reproduced locally by seeding 3,000 synthetic clients/threads/messages into a throwaway workspace: hover on a row took up to 1.6s, and mounting the list blocked first paint badly. Fixed by wrapping the list in react-aria-components' `Virtualizer` + `ListLayout` (HeroUI's own officially-supported pattern, re-exported from `@heroui/react/rac` — no new dependency) so only visible rows become real DOM nodes, reused on scroll. Also fixed `computeStatusesForClients`'s raw SQL to bind client IDs as a real Postgres array parameter (`= ANY(${clientIds})`) instead of string-interpolating them into the query text.
**Measured:** rendered DOM rows dropped from 3,001 to ~17–22 (viewport + overscan); hover latency dropped from up to 1.6s to ~0.07–0.3s. Verified scrolling still recycles rows correctly (row 0 → row 60 content after a scroll) and the visual layout is unchanged (screenshot-verified). Full typecheck + relevant test suites (18 tests) pass.
**Not fixed, left as a follow-up:** `getThreads`'s 1.58MB payload at 3,000 rows (acceptable on localhost, could matter on a slow/mobile connection) and the fact that every client — including archived ones — is fetched on every load/poll/socket event, not just ones with a real conversation. Real pagination needs care: the whole point of `eb38e63` was "every client must count toward the filter/status options," so a page-limited fetch would need a separate lightweight count/filter-options endpoint rather than depending on the full row fetch, to avoid reintroducing that bug. Excluding archived clients from the default view is a product decision, not made here.
**Effort:** Done (virtualization + query-binding fix). Pagination follow-up: Medium.
**Priority:** Resolved / Medium (follow-up)

---

## 2026-10-16 — server/src/lib/libraryClone.ts (admin re-seed resurrects merged categories)
**Type:** Shortcut
**What:** `seedWorkspaceLibrary` (super-admin "re-seed" of the food categories/items library into one workspace) adds every master row whose `name_en` isn't already in that workspace. After a coach has merged categories, re-seeding brings the merged-away default categories back, and re-adds master foods that were moved under their old category names.
**Why it matters:** Silently undoes a coach's tidy-up in that workspace. It is a manual, rare admin action, and the coach's own foods are never touched — but the swap pools they built by merging get split again.
**Effort:** Medium (make the re-seed skip categories/items listed as sources in `food_category_merges`, or ask before re-adding)
**Priority:** Low

---

## 2026-10-16 — server/src/modules/nutrition/foodCategoryMerge.service.ts (merge log retention)
**Type:** Shortcut
**What:** `food_category_merges` is never pruned, and each row stores the id + previous category string of every moved food item as JSONB (~60 bytes per item). Only the latest merge can be undone, so older rows are history only.
**Why it matters:** Slow table growth — a merge of a category with thousands of foods writes a row of a few hundred KB. No correctness impact.
**Effort:** Small (delete `moved_items` — or the whole row — for merges that are undone or older than N days, e.g. a scheduled job that nulls `moved_items` after 90 days)
**Priority:** Low

---

## 2026-10-16 — Operations dashboard: capacity unit is calendar days, not working days
**Type:** Shortcut
**What:** Demand vs capacity uses a 1/3/7 calendar-day horizon (capacity x days). Weekends, days off, holidays and leave are not modelled, so a 7-day window assumes every counted trainer works all 7 days.
**Why it matters:** Utilization is understated over weekends or when a trainer is on leave. Coaches must pick capacity numbers that already average in days off.
**Effort:** Medium (per-member working-days mask or leave table, then count working days in the horizon)
**Priority:** Medium

---

## 2026-10-16 — Operations dashboard: free-text package names (`clients.current_package`)
**Type:** Knowledge
**What:** The "By package" breakdown groups by `clients.current_package`, a free-text copy of the package name, not by `package_variations`/`packages` ids. A renamed package splits into two buckets (old name vs new); clients with no package fall into a "No package" bucket.
**Why it matters:** Counts can look fragmented after renames. The Plans Queue package column has the same limitation, so the two stay consistent with each other.
**Effort:** Medium (group via `current_package_variation_id` -> `packages.id`, backfill clients where it is null)
**Priority:** Low

---

## 2026-10-16 — Stray branch holds an earlier operations dashboard; migrations 089/090 drift
**Type:** Knowledge
**What:** Commit `f9b2baf` ("operations dashboard - SLA tracking, plans queue, thread assignment") lives only on `fix/signup-orphan-user-takeover`, never merged to `dev` or `main`. It added `workspace_members.daily_plan_capacity` (migration `089`, already applied to some databases incl. the dev DB). The new Operations dashboard deliberately reuses only that column name/semantics; none of the SLA work was brought over. Migration `100_ops_capacity.js` uses `IF NOT EXISTS`, so it applies whether or not `089` ran. Its `down` does not drop `daily_plan_capacity` (it may be owned by `089`). Also: the local test DB needed `node-pg-migrate up --no-check-order` because `pgmigrations` records files absent from this branch.
**Why it matters:** Someone could later merge that branch and get a second, conflicting dashboard and a duplicate-column migration. Migration order checks fail on any DB that ran `089`/`090`.
**Effort:** Small to decide (merge, port what is wanted, or delete the branch); see also the 2026-09-22 drift entries above.
**Priority:** Medium

---

## 2026-10-16 — Operations dashboard: queue drill-down seeds DataTable sessionStorage
**Type:** Shortcut
**What:** Clicking a number on the Operations tab opens the Plans Queue pre-filtered by writing `datatable:plans-queue-main-<slug>` to sessionStorage (`components/operations/queueDrilldown.js`). It is coupled to PlansQueueTable's `persistKey` and DataTable's stored shape, and is lost if sessionStorage is blocked.
**Why it matters:** Renaming the persistKey silently breaks drill-down (the queue just opens unfiltered).
**Effort:** Small (read filters from URL query params in plans-queue/page.js and pass an initial-filters prop)
**Priority:** Low

---

## 2026-10-16 — Operations dashboard: counts match the Plans Queue, including archived/deleted clients
**Type:** Knowledge
**What:** "Needs action" = `form_requests.status = 'submitted'` and `archived_at IS NULL`, exactly the queue's need-action bucket. Like the queue, it does not exclude requests of archived or soft-deleted clients. Aggregates run live (no caching) and the owner's capacity is a workspace-level setting (`owner_daily_plan_capacity`).
**Why it matters:** Dashboard and queue numbers agree, but a deleted client's open request still counts as demand until archived.
**Effort:** Small (filter in both queue and dashboard together)
**Priority:** Low

---

## 2026-10-17 — Team Workload: days off are weekly only (no holidays or leave)
**Type:** Shortcut
**What:** Each team member now has weekly days off (`workspace_members.days_off`, `workspaces.owner_days_off`), and capacity, the look-ahead windows, "days to clear" and the capacity chart all honour them. Public holidays, one-off days off and leave are still not modelled. This resolves the earlier "calendar days, not working days" entry for the weekly pattern only.
**Why it matters:** Over a holiday week the team looks more available than it is.
**Effort:** Medium (a per-person list of dated absences, counted alongside the weekly days off)
**Priority:** Medium

---

## 2026-10-17 — Team Workload: past capacity is replayed with today's role and active status
**Type:** Shortcut
**What:** The capacity line and the KPI mini charts replay each person's past limit and days off from `capacity_history`, but a person's role and active flag are today's: past role changes and deactivations are not recorded, and people who have since left the team are not counted in past capacity.
**Why it matters:** Past capacity can read slightly different from what the team really had, mainly around someone being deactivated or removed.
**Effort:** Medium (record role/active changes in the same history table)
**Priority:** Low

---

## 2026-10-17 — Team Workload: waiting-plans history is estimated
**Type:** Shortcut
**What:** The "plans waiting" mini chart and the "vs last week" change rebuild the backlog of past days from each request's submitted, finished and archived dates (`operations.kpi.ts`). A review that was later undone loses its finish date, so a few past days can read slightly high. No daily snapshots are stored.
**Why it matters:** Small inaccuracies in the history shape and the weekly change; today's number is always live and exact.
**Effort:** Medium (a nightly snapshot table of the headline numbers)
**Priority:** Low

---

## 2026-10-17 — Team Workload: finished plans are credited via `action_taken_by`, older rows fall back to the assignee
**Type:** Knowledge
**What:** `form_requests.action_taken_by` (migration 103) is set when a request is marked done in the Plans Queue or closed out by activating a plan, and cleared if the review is undone. Rows finished before that migration have no finisher, so they are credited to the assignee, or shown as "finished, but nobody recorded" when there is none. Review-only check-ins are not counted as finished plans.
**Why it matters:** Daily finished counts for dates before the migration reflect assignment, not necessarily who did the work.
**Effort:** None needed; it corrects itself going forward.
**Priority:** Low

---

## 2026-10-17 — Team Workload service level: one goal for the whole workspace, measured in elapsed days
**Type:** Shortcut
**What:** The Service level panel judges every finished plan against a single workspace goal (`workspaces.service_target_days`, default 2, set by an owner/manager). Turnaround is elapsed time from the client submitting to the plan being finished, so weekends and a person's days off count as waiting. There is no goal per package, per plan type or per form. (An earlier unmerged branch had per-form targets, `forms.sla_target_days`; none of that was brought over.)
**Why it matters:** A plan submitted on Thursday evening can miss a 2-day goal purely because of a weekend, and a premium package cannot be held to a tighter goal than a basic one.
**Effort:** Medium (per-package or per-form goals, and counting only working days)
**Priority:** Low

---

## 2026-10-28 — Auth middleware reports any database error as "Invalid token"
**Type:** Risk
**What:** `authMiddleware` (`server/src/middleware/auth.ts`) wraps the JWT check and the session lookup in one `try/catch` and answers every failure with `401 Invalid token`. A database error, such as "too many clients already", is therefore indistinguishable from a bad login.
**Why it matters:** During a real database outage or connection spike, coaches would be bounced to the login page instead of seeing a server error. It also hid a test-suite connection leak behind misleading 401s (fixed in the test setup the same day).
**Effort:** Small (verify the JWT in its own `try/catch`, let session-lookup errors reach the error handler as a 500)
**Priority:** Medium

---

## 2026-10-28 — Type errors in server tests and scripts are hidden by ts-jest
**Type:** Shortcut
**What:** `tsc --noEmit -p tsconfig.test.json` reports type errors in `tests/integration/billingFawaterak.test.ts`, `trainingPlanSaveNumericFields.test.ts`, `tests/unit/packages.serializer.test.ts` and a few `src/scripts/*` files. The tests still run.
**Why it matters:** The test and script code is not type-checked in CI, so real type mistakes there go unnoticed.
**Effort:** Small to medium
**Priority:** Low

## 2026-11-06 — Demo client

**Type:** Shortcut / Risk
**What:** (1) The demo client signs in to the client app with a fixed email and password (`demoClient.content.ts`), shown to the coach; anyone who knows a workspace slug could open that demo (sample data only). (2) Every new place that counts clients, transactions or form requests for a workspace must add `is_demo = FALSE`; there is no central guard, so a missed spot would count the demo. (3) The before/after admin comparison is by signup date, not a randomized test, so seasonality can mislead. (4) Demo packages/forms stay visible in pickers, labelled "Demo", until the demo is deleted. (5) No food-diary or workout-log sample entries yet.
**Why it matters:** (1) low, sample data; (2) silent inflation of stats or limits; (3) can over- or under-credit the feature.
**Effort:** S (1), M (2: a view or helper), S (3), S (4), S (5)
**Priority:** L (1), M (2), M (3), L (4-5)

## 2026-11-06 — Getting-started checklist and arrow guide

**Type:** Shortcut / Risk
**What:** (1) The arrows find their targets by link `href` and `data-guide` attributes on buttons (`client/app/components/guide/guideSteps.js`); renaming a route or dropping an attribute silently breaks one step, and no test covers the client side. (2) The checklist status is read every 5 s while it is showing (new owners only, first 30 days). (3) "Add a form" and "add questions" are tracked as first-time events in `demo_client_events` (a table named for the demo), not by inspecting the forms. (4) The starter package still has a fixed price (1000 EGP) and currency. (5) Feedback prompts are held back for the whole time the checklist shows.
**Why it matters:** (1) a broken step shows no arrow and nobody notices; (2) one cheap request per owner per 5 s; (3) a misleading table name; (4) a placeholder price could be mistaken for a real one; (5) feedback is delayed for new coaches.
**Effort:** M (1: component tests), S (2), S (3: rename), S (4), S (5)
**Priority:** M (1), L (2-5)

## 2026-11-18 — In-process caches assume a single API process

**Type:** Shortcut / Risk
**What:** The portal access cache and the coach session cache live in the API process's memory. Writes clear them in the same process; other processes would only see a change after the TTL (30 s by default). Cache hits also skip a database check on revoked sessions for up to that long if a revoke happens outside `revokeSession`.
**Why it matters:** The day the API runs as several processes (or behind a cluster), a logout or access change can take up to 30 s to apply on the other ones. Set the TTLs to 0, or move to a shared store, before scaling out.
**Effort:** M (shared store or pub/sub invalidation)
**Priority:** L (single instance today)

## 2026-11-18 — Full-list pages load every row (limit at about 10,000 clients)

**Type:** Shortcut
**What:** The Clients page loads `/clients?limit=10000` on open and again after every create, archive or restore; Finance loads `/transactions?limit=10000` and all clients; Messenger loads `/messenger/threads` (every client); the Plans queue loads every non-archived request. Search, filters and sorting then run in the browser. Measured on 10,000 clients: 0.5-1.5 s and 4-10 MB per load (server), about 1 s of Node CPU each, and a burst of several at once peaks the API's memory (mitigated by the heap cap and the request gate, not removed).
**Why it matters:** Big workspaces stay the slowest and the likeliest to trigger memory restarts; cost grows with client count. Browsers also hold all rows in memory.
**Effort:** L (server-side pagination, filtering and sorting per page, with UI changes; the status filter needs the status computed in SQL or kept per client)
**Priority:** H for workspaces above a few thousand clients, M otherwise

## 2026-11-28 — Register then login in the same second returns 500 ✅ RESOLVED 2026-11-28

**Type:** Bug (rare)
**What:** `register` and `login` both sign a JWT with the same payload; within the same second the token (and so `user_sessions.token_hash`, which is unique) is identical, and the second `createSession` fails with a unique-constraint error that surfaces as a 500. Found while writing the academy tests; not caused by them.
**Why it matters:** Practically only automated flows hit it (a human takes longer than a second), but any retry-happy client could.
**Effort:** S (add a random `jti` to the token payload, or upsert the session)
**Priority:** L
**Resolution:** `issueToken` now signs every token with a random `jwtid`, so tokens are unique even for an identical payload in the same second. It also hit the academy flow ("log in to join" → `switch-workspace` to the workspace the login already selected); covered by a unit test and two integration tests.

## 2026-11-28 — Two lists of reserved subdomains

**Type:** Duplication
**What:** The server's `RESERVED_SLUGS` (`lib/slugRegistry.ts`) and the client's `RESERVED` set in `proxy.js` are separate lists and already differed before academies (the proxy only needs the routing-critical subset). Academy slugs are never in the proxy list on purpose; they are found by asking the API.
**Why it matters:** A new routing-critical subdomain (like `my` or `admin`) has to be added in both places.
**Effort:** S (expose the list from the API at build/start, or a shared constants file)
**Priority:** L

## 2026-11-28 — Local test database has out-of-order migration history

**Type:** Environment
**What:** `fitforce_x_test` records some migrations in a different order than their numbers, so `node-pg-migrate up` refuses with "Not run migration 066 … preceding already run migration 069". Migrations 106-115 were applied with `--no-check-order`.
**Why it matters:** Anyone setting up the same way hits it; production deploys (`deploy.sh`) are unaffected because they start from `schema.sql` and replay in order.
**Effort:** S (rebuild the test DB from `schema.sql` + `migrate up`)
**Priority:** L

## 2026-11-28 — schema.sql cannot be replayed with the migrations (fresh-database path)

**Type:** Risk
**What:** `schema.sql` is a dump that already contains columns added by later migrations (for example `plans.trial_days`), but the `pgmigrations` rows in it stop at migration 020. On a brand-new database, `deploy.sh`'s "restore schema.sql, then `npm run migrate`" path therefore fails at the first migration that adds an existing column (`ALTER TABLE "plans" ADD … trial_days` → "already exists"). Found while trying to build a scratch database for the academies walkthrough.
**Why it matters:** The documented bootstrap for an empty database does not work, so a rebuild-from-scratch (new server, disaster recovery) would stall. Existing databases are unaffected.
**Effort:** M (regenerate `schema.sql` from a fully migrated database, including its full `pgmigrations` rows; or squash the early migrations)
**Priority:** M

## 2026-11-28 — The API runs migrations on every start, and a history-order error stops it

**Type:** Knowledge
**What:** `server/src/server.ts` runs `npm run migrate` at boot (any `NODE_ENV` except `test`) and exits if it fails, and `deploy.sh` runs it before restarting. A `pgmigrations` table with rows that have no file in the repo (089 and 090 come from an unmerged branch, see the 2026-09-22 entry) or rows recorded out of order makes `node-pg-migrate` refuse with "Not run migration X is preceding already run migration Y", so neither the deploy nor the API can start.
**Why it matters:** Any database that picked up migrations from another branch blocks the next deploy until its history is checked. Check a target database before deploying (read-only comparison of `pgmigrations` against the files in `server/migrations/`).
**Effort:** S (a pre-deploy check script)
**Priority:** M

## 2026-11-28 — Uploaded images are not served in local-disk mode

**Type:** Dev environment
**What:** Without S3 configured, `putBuffer` saves uploads under `server/uploads/` and `toPublicUrl` returns a relative `/uploads/<key>`, but the API has no static route for it and the web app resolves it against its own host, so branding logos (workspace and academy) show as broken images locally. The academies and branding tests also leave their uploaded files behind in `server/uploads/branding/`.
**Why it matters:** Local testing of anything with a logo needs S3 credentials or a workaround; test runs slowly accumulate files.
**Effort:** S (serve `uploads/` in non-production, and delete test uploads in `afterAll`)
**Priority:** L

## 2026-11-29 — Four copies of the pay-for-a-plan dialog

**Type:** Duplication
**What:** The "choose a method → create-invoice → manual / gateway panel" flow now exists in four places: the register wizard, the Subscription settings page, the upgrade popup (`UpgradeModal`) and the new `PlanCheckout` (used by the academy plans page). `PlanCheckout` was built as the shared version, but the three older copies were left alone to avoid touching live paid-upgrade UI in the same change.
**Why it matters:** A change to checkout (new method, new error code such as `plan_not_available`) has to be made in four places or it behaves differently depending on where the coach starts.
**Effort:** M (move the three older flows onto `PlanCheckout`, with the register wizard's extra register-then-pay step handled by the caller)
**Priority:** M

## 2026-11-29 — Academy commission: simplifications to revisit

**Type:** Shortcut
**What:** Commission is calculated on the gross amount collected (gateway fees are not netted, because they are not stored per payment). A payment is either paid or not, so a partial refund is not modelled (a refund voids the whole entry). A statement month is a calendar month in Cairo time (`STATEMENT_TIME_ZONE` in `lib/commission.ts`). Payouts are recorded by hand and nothing reconciles them against a bank.
**Why it matters:** If you start netting fees or handling partial refunds, the entry needs a fee / refunded amount column and the statements need to subtract them; existing entries would be treated as zero-fee, zero-refund.
**Effort:** M
**Priority:** L (until academies earn meaningful amounts)

## 2026-11-29 — prisma generate fails while the dev API is running; C: fills up during test runs

**Type:** Dev environment
**What:** (1) On Windows `npx prisma generate` fails with EPERM when the dev API holds `query_engine-windows.dll.node`; renaming the loaded DLL aside lets generate succeed (the running API keeps its loaded copy). That left `server/node_modules/.prisma/client/query_engine-windows.dll.node.locked-by-dev-api` (and older `.tmp*` leftovers from failed generates), which can be deleted once the API is stopped. (2) Postgres lives in `C:/pgdata` with `max_wal_size = 1GB`, and C: has been at 98-100% full; heavy test runs churn the write-ahead log, and with C: nearly full Node itself sometimes failed to start ("Fatal process out of memory: Re-embedded builtins").
**Why it matters:** A full local disk can crash Postgres (which also hosts the dev database) and makes test runs flaky for reasons unrelated to the code.
**Effort:** S (free space on C:, or lower `max_wal_size` / move the data directory to D:)
**Priority:** M

## 2026-11-29 — One academies test failed once under load

**Type:** Knowledge
**What:** `academies.test.ts › sign-up through an academy links the new workspace to it` failed once when the academy and billing suites ran together while C: was nearly full and a Node process was crashing for lack of memory. It passed alone, three times in a row in its own file, and in every later combined run. The failure message was not captured, so the cause is inferred (resource pressure), not proven.
**Why it matters:** If it recurs on a healthy machine it is a real race (sign-up runs background library cloning after the response).
**Effort:** S (re-run with full output next time it fails)
**Priority:** L

## 2026-11-29 — Academy landing: text overrides are keyed by message path

**Type:** Risk
**What:** An academy's re-worded text is stored under the `lp.*` message path (e.g. `hero.title`, `day.steps.2.title`). If the landing redesign renames, moves or removes a message key, the academy's override for it silently stops applying (the page falls back to the FitForce default) and the Admin editor no longer shows it. Arrays are overridden by index, so reordering items in `en.json` would put an academy's text on the wrong item.
**Why it matters:** An academy could lose, or mis-place, wording without any error after a redesign.
**Effort:** M (a check that lists stored override keys with no matching message, run in CI or from Admin; keep keys stable and append array items rather than reordering)
**Priority:** M

## 2026-11-29 — Academy landing: shortcuts and rough edges

**Type:** Shortcut
**What:** (1) Local dev serves uploads from the API at `/uploads/...` and the API's security headers block them cross-origin, so a custom hero image shows as broken locally (object storage in production should be fine; not verified there). (2) The public page and plans are cached up to about 60 s (API 30 s plus Next data cache), so an Admin change can take that long to appear. (3) The root layout ships all of the default FitForce messages in every page's HTML payload, including academy pages; they are not displayed, but a text search of the page source finds FitForce copy. (4) An academy with no logo shows the FitForce logo in the nav. (5) The seed script's contact number is a placeholder. (6) Logos are still stored on the academy (shared with its sign-up and coach pages), not per landing draft, so changing one is immediate, not part of draft/publish. (7) Uploaded images dropped from a draft are deleted unless the published page uses them; an upload abandoned between two Admin sessions is not swept. (8) The `?lang` option is open to anyone on an academy host (harmless: it only shows the page in that language).
**Why it matters:** Each is small, but (1), (3) and (4) are what a reviewer will notice first.
**Effort:** S each (serve uploads with a cross-origin policy in dev; send only the `lp` messages to academy pages; academy-name text logo fallback)
**Priority:** L

## 2026-11-29 — Academy landing: what was not verified

**Type:** Knowledge
**What:** The full server suite was never run to completion on this branch (it finished 2 of 93 files in 22 minutes, both failures: a pdf-export unique-constraint error on `(workspace_id, name)`, and a deadlock in the test-cleanup `TRUNCATE` in `academies.test.ts`; whether either relates to this work was not confirmed). Targeted runs passed earlier (landing config unit tests, the landing integration tests at the time of writing) but the last change (the "unpublished changes" flag after a reset) was only type-checked. No production build (`next build`) was run for the client; it was exercised with `next dev --webpack` from a git worktree. Reset from a published state was observed in the editor, but the public page's return to defaults after that Reset was not watched end to end. Image upload, publish, reset and the text editor were exercised in a browser against a scratch database, not against object storage.
**Why it matters:** "Nothing regressed" is not proven for the rest of the server.
**Effort:** M (run the suite on a healthy machine; investigate the two failures; run `next build`)
**Priority:** H (before merge)
