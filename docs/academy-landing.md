# Academy landing pages: how to run them

An academy's address (`<academy>.<root>/`) shows the FitForce landing page rendered with that academy's content. Everything is
edited in **Admin → Academies → Landing** (draft, live preview, Publish). Rules for changing the landing page itself are in
`landing-contract.md`; known gaps are in `academy-landing-debt.md`.

## What an academy can change

Colours (accent, background), logos, hero image, share image, favicon, contact link, any text in both languages, the FAQ,
which sections show, search/share title and description, and the product screenshots (below). Anything left empty falls back
to the FitForce default in the same language. Publishing needs a contact link and the Arabic hero title, hero subtitle and SEO
description.

## Favicon

Upload a square image (at least 64x64) in the editor. It is kept as a 512x512 PNG and used on every page of the academy's
address (landing, login, register…), including `/favicon.ico`, so no FitForce icon is picked by mistake.

## Product screenshots

The landing shows twelve pictures of the app (the dashboard at the top, five dashboard screens, four phone screens and the two
dialog pictures in "Bring your own content"), in each language. By default they are FitForce's. **Landing → Product
screenshots** lists them with the size each needs; upload the academy's own screenshot per screen and language, or use
"Use the FitForce screenshots" to go back. Each upload goes to the draft; Publish puts it on the live page.

An upload must have the shape of its screen (2400×1650, 2304×1440, 2400×1440 or a phone's 1170×2532, any scale; the two dialog
pictures take any wide shape) so the page can lay it out. A screenshot can be taken in the academy's own app: its branding (name,
logo, accent colour) shows in the coach app, and in the client portal when the workspace's plan includes custom branding.

## Command line

`server/scripts/applyAcademyLanding.ts` applies a prepared config (and images, favicon, dark logo) as a draft, `--publish-only`
publishes it, `--reset` clears it. See `server/scripts/academy-landing/drasherif.json` for a full example.
