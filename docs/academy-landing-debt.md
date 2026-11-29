# Academy landing page: debt and open items

Kept in its own file (same format as DEBT.md) so it can be moved into DEBT.md when convenient.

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
