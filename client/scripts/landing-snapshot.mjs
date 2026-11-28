#!/usr/bin/env node
// Snapshot the server-rendered main landing page ("/") in both languages and compare two snapshots.
// Used to prove a change leaves the FitForce landing page exactly as it was.
//
//   node scripts/landing-snapshot.mjs capture <label> [port]    needs `next dev` (or `next start`) on that port
//   node scripts/landing-snapshot.mjs compare <labelA> <labelB>
//
// A snapshot is the <main class="lp"> markup plus the head facts that matter for SEO (title, description,
// Open Graph / Twitter tags, canonical, JSON-LD). Snapshots live in the OS temp folder, not in the repo.
// Capture twice from the same code first (labels `a`, `b`) to see that the page is deterministic.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(tmpdir(), "fitforce-landing-snapshots");
const LOCALES = ["en", "ar"];

function between(html, start, end) {
    const from = html.indexOf(start);
    if (from < 0) return null;
    const to = html.indexOf(end, from);
    return to < 0 ? null : html.slice(from, to + end.length);
}

function headFacts(html) {
    return {
        title: (html.match(/<title>([^<]*)<\/title>/) || [])[1] ?? null,
        htmlTag: (html.match(/<html[^>]*>/) || [null])[0],
        metas: [...html.matchAll(/<meta\s+[^>]*>/g)].map((m) => m[0])
            .filter((tag) => /name="(description|robots|twitter:[a-z:]+)"|property="(og:[a-z:]+)"/.test(tag)).sort(),
        canonical: (html.match(/<link rel="canonical"[^>]*>/) || [null])[0],
        jsonLd: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]),
    };
}

async function capture(label, port = "3000") {
    const dir = join(ROOT, label);
    mkdirSync(dir, { recursive: true });
    for (const locale of LOCALES) {
        const response = await fetch(`http://127.0.0.1:${port}/`, { headers: { cookie: `NEXT_LOCALE=${locale}` } });
        const html = await response.text();
        const main = between(html, '<main class="lp"', "</main>");
        if (response.status !== 200 || !main) throw new Error(`${locale}: status ${response.status}, <main class="lp"> found: ${Boolean(main)}`);
        writeFileSync(join(dir, `${locale}.main.html`), main);
        writeFileSync(join(dir, `${locale}.head.json`), JSON.stringify(headFacts(html), null, 2));
        console.log(`${label}/${locale}: ${main.length} characters of <main>`);
    }
}

function compare(labelA, labelB) {
    let different = 0;
    for (const locale of LOCALES) {
        for (const file of [`${locale}.main.html`, `${locale}.head.json`]) {
            const [a, b] = [labelA, labelB].map((label) => {
                const path = join(ROOT, label, file);
                if (!existsSync(path)) throw new Error(`Missing snapshot: ${path}`);
                return readFileSync(path, "utf8");
            });
            const same = a === b;
            if (!same) different++;
            console.log(`${same ? "IDENTICAL" : "DIFFERENT"}  ${file}`);
        }
    }
    process.exitCode = different ? 1 : 0;
}

const [command, a, b] = process.argv.slice(2);
if (command === "capture" && a) capture(a, b).catch((error) => { console.error(error.message); process.exit(1); });
else if (command === "compare" && a && b) { try { compare(a, b); } catch (error) { console.error(error.message); process.exit(1); } }
else { console.error("Usage: landing-snapshot.mjs capture <label> [port] | compare <labelA> <labelB>"); process.exit(2); }
