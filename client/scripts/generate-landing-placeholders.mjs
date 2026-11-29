#!/usr/bin/env node
// Writes server/src/lib/landingPlaceholders.json: for every landing text that contains `{placeholders}`, the names
// the page fills in. The server uses it to accept an academy's re-wording only when it keeps exactly those names
// (and no other braces). Re-run after adding or changing a placeholder in messages/*.json:
//
//   node scripts/generate-landing-placeholders.mjs          write the file
//   node scripts/generate-landing-placeholders.mjs --check  exit 1 if the file is out of date (CI / test)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "..", "server", "src", "lib", "landingPlaceholders.json");
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;

function walk(node, path, found) {
    if (typeof node === "string") {
        const names = [...new Set([...node.matchAll(PLACEHOLDER)].map((match) => match[1]))].sort();
        if (names.length) found[path.join(".")] = names;
    } else if (Array.isArray(node)) {
        node.forEach((child, index) => walk(child, [...path, String(index)], found));
    } else if (node && typeof node === "object") {
        for (const [name, child] of Object.entries(node)) walk(child, [...path, name], found);
    }
}

export function generate() {
    const found = {};
    // The English and Arabic defaults must use the same names (lib/landingTexts.test.js checks that too); keys come from English.
    walk(JSON.parse(readFileSync(join(root, "messages", "en.json"), "utf8")).lp, [], found);
    return `${JSON.stringify(Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const next = generate();
    if (process.argv.includes("--check")) {
        let current = "";
        try { current = readFileSync(target, "utf8"); } catch { /* missing = out of date */ }
        if (current !== next) { console.error("landingPlaceholders.json is out of date: run node scripts/generate-landing-placeholders.mjs"); process.exit(1); }
        console.log("landingPlaceholders.json is up to date");
    } else {
        writeFileSync(target, next);
        console.log(`wrote ${target}`);
    }
}
