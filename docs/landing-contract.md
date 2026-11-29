# Landing contract

The main FitForce landing page and every partner (academy) landing page are **one set of components**. A
partner's page is the same page rendered with different content. Follow these four rules when you redesign or
extend the landing page and every partner page follows the change automatically.

## 1. Read all text from `lp.*`

Every visible string comes from `useTranslations("lp.<section>")` (or `t.raw()` for lists). Never hard-code
copy in a component. A partner's saved text is merged over `messages/{en,ar}.json` under `lp`, so a string
that lives there becomes editable per partner, per language, with no extra work, and the Admin editor lists it
automatically.

- Keep the same keys in `en.json` and `ar.json` (`lib/landingMessages.test.js` checks it).
- Plain text only: no HTML, no markup in a message. Placeholders (`{year}`, `{count}`) are allowed; keep them
  in the default string and partners cannot remove them.
- Lists of a fixed length that match fixed artwork (4 day steps, 4 before/after rows) stay that length.

## 2. Register every section

The page is `LANDING_SECTIONS_META` in `lib/landingSections.js`, rendered in that order.

- Add a section = one entry in `LANDING_SECTIONS_META` (`id`, `label`, `required`, `academyDefault`) + one
  line in `SECTION_COMPONENTS` in `components/lp/LandingPage.js`. Admin gets its on/off toggle automatically.
- Never rename or reuse an `id`: partners' saved settings refer to it.
- `academyDefault: false` for anything that is FitForce proof rather than product (live platform numbers, FitForce
  coaches, the FitForce demo).
- `required: true` only for the frame of the page (navigation, hero, footer).

## 3. Use the tokens, never a literal colour

The accent is `--lp-blue` (solid), `--lp-blue-rgb` (channels, for translucency) and `--lp-blue-soft` (end of the
headline gradient).

```css
background: rgb(var(--lp-blue-rgb) / 0.26);   /* not rgba(47, 169, 255, 0.26) */
border-color: var(--lp-blue);                  /* not #2fa9ff */
```

After editing `landing.css`, run `node scripts/tokenize-landing-accent.mjs` (idempotent; it converts any
hard-coded accent back to tokens). `--check` fails if one is left, and `lib/landingTokens.test.js` runs the same
check. The page is dark; a partner may only choose the accent and a dark background.

## 4. Take everything that is not copy from the landing content

Things a partner changes that are not text (logo, hero image, contact link, demo video, plans source,
legal-link base, dashboard URL) come from `useLandingContent()` (`app/contexts/landing.js`), never from a
constant imported into the section. The defaults are FitForce's values, so the main page needs no props.

- A new hard-wired FitForce value (a number, a URL, an image path that is the same for everyone) belongs in that
  default content, not inside the component.
- Pricing reads only `pricing.plansUrl`. A partner page must never fall back to the public plans.
- A contact button must be hidden when `contact.enabled` is false; there is no fallback to FitForce's number.

## Proving the main page did not change

```
npm run dev                                     # in client/, any port
node scripts/landing-snapshot.mjs capture before 3000
# ...make the change...
node scripts/landing-snapshot.mjs capture after 3000
node scripts/landing-snapshot.mjs compare before after   # IDENTICAL for en and ar, or the change is visible
```

For an intentional redesign the comparison will differ; for a refactor or a partner-page change it must not.

## What happens to a partner's edits when you change the messages

The Admin editor builds its fields from `messages/en.json` and `ar.json` (`lp.*`, in `lib/landingTexts.js`), and a
partner's saved text is keyed by message path (`hero.title`, `day.steps.2.title`).

- **New string**: appears in the editor automatically. Put it in an editable group (`nav`, `hero`, `problem`, `day`,
  `bring`, `pricing`, `faq`, `cta`, `footer`, `bar`, `wa`); other groups (`coaches`, `demo`, `meta`, `phones`, `ui`) are
  not partner-editable. The server accepts the same list (`EDITABLE_TEXT_GROUPS` in `server/src/lib/landingConfig.ts`;
  `lib/landingTexts.test.js` fails if the two differ).
- **Renaming or removing a key**: a partner's override for it silently stops applying. Prefer adding a key to renaming one.
- **Arrays are overridden by index**: do not reorder items of an existing array (append instead), or a partner's text lands
  on the wrong item. The FAQ (`faq.items`) and the quick questions (`wa.questions`) are the exceptions: partners replace
  them as whole lists.
- **Placeholders**: a partner's text must keep every `{placeholder}` of the default and add no other braces. After adding or
  changing a placeholder run `node scripts/generate-landing-placeholders.mjs` (it writes
  `server/src/lib/landingPlaceholders.json`; a test fails if it is stale). ICU plurals are not editable: lock the key in
  `LOCKED_KEYS` (`lib/landingTexts.js`) and `LOCKED_TEXT_KEYS` (server).
- **Contact buttons** must go through `useLandingContent().contact` and disappear when `contact.enabled` is false. A partner
  page never shows FitForce's WhatsApp number. Their icon, colour and label follow `contact.kind` (`whatsapp` keeps the green
  WhatsApp look; `url` and `email` get a neutral "Contact us" button): use `ContactIcon` / `contactButtonClass` in `LpCta.js`.

## Where the partner page lives

`app/academy/[academySlug]/(landing)/page.js` fetches the academy's published config on the server
(`lib/academyLandingServer.js`), merges it into the messages (`lib/academyLanding.js`) and renders `LandingPage` with the
partner's content. The sign-up pages next to it are in `(shell)/`. Meta Pixel and Clarity do not load on academy hosts.
Admin: Academies -> Landing (`app/(admin)/admin/academies/[id]/landing`), with a live preview of the saved draft.
