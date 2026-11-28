#!/usr/bin/env node
// Keeps the landing page's accent colour themable.
//
// landing.css must never hard-code the FitForce blue: every use goes through the tokens declared on
// `.lp` so an academy (or anyone) can re-skin the page by overriding three custom properties.
//
//   --lp-blue       #2fa9ff           solid accent (text, borders, solid buttons)
//   --lp-blue-rgb   47 169 255        the same colour as channels, for translucent uses:
//                                     rgb(var(--lp-blue-rgb) / 0.26)
//   --lp-blue-soft  #a9deff           the light end of the headline gradient
//
// Usage (from client/):
//   node scripts/tokenize-landing-accent.mjs           rewrite landing.css in place (idempotent)
//   node scripts/tokenize-landing-accent.mjs --check   exit 1 if anything is still hard-coded
//
// Re-run it after editing landing.css (for example after a redesign): copy-pasted hard-coded blues are
// converted back to tokens, and --check is what the unit test and CI call.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "landing.css");

export const ACCENT_RGB = "47 169 255";
export const ACCENT_HEX = "#2fa9ff";
export const ACCENT_SOFT_HEX = "#a9deff";

// rgba(47, 169, 255, 0.26) / rgb(47,169,255) in any spacing.
const RGBA_ACCENT = /rgba?\(\s*47\s*,\s*169\s*,\s*255\s*(?:,\s*([0-9.]+%?)\s*)?\)/gi;
// Declaration lines are the only place the literal values may appear.
const DECLARATION = /^\s*--lp-blue(?:-rgb|-soft)?\s*:/;

export function tokenize(css) {
    const lines = css.split("\n").map((line) => {
        if (DECLARATION.test(line)) return line;
        return line
            .replace(RGBA_ACCENT, (_match, alpha) => `rgb(var(--lp-blue-rgb)${alpha ? ` / ${alpha}` : ""})`)
            .replace(new RegExp(ACCENT_HEX, "gi"), "var(--lp-blue)")
            .replace(new RegExp(ACCENT_SOFT_HEX, "gi"), "var(--lp-blue-soft)");
    });
    let result = lines.join("\n");
    // The two helper tokens are declared right after --lp-blue on the base `.lp` rule, once.
    if (!/--lp-blue-rgb\s*:/.test(result)) {
        result = result.replace(
            /^(\s*)--lp-blue:\s*#2fa9ff;[^\n]*$/m,
            (line, indent) => `${line}\n${indent}--lp-blue-rgb: ${ACCENT_RGB};\n${indent}--lp-blue-soft: ${ACCENT_SOFT_HEX};`,
        );
    }
    return result;
}

/** Lines that still hard-code the accent outside a token declaration. */
export function findHardCoded(css) {
    return css.split("\n").flatMap((line, index) => {
        if (DECLARATION.test(line)) return [];
        const hit = new RegExp(RGBA_ACCENT.source, "i").test(line)
            || new RegExp(`${ACCENT_HEX}|${ACCENT_SOFT_HEX}`, "i").test(line);
        return hit ? [{ line: index + 1, text: line.trim() }] : [];
    });
}

/** The inverse transform: turns tokenised accent uses back into the literal values. */
export function detokenize(css) {
    return css
        .replace(/rgb\(var\(--lp-blue-rgb\)(?: \/ ([0-9.]+%?))?\)/g, (_m, alpha) => `rgba(47, 169, 255${alpha ? `, ${alpha}` : ""})`)
        .replace(/var\(--lp-blue-soft\)/g, ACCENT_SOFT_HEX);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const css = readFileSync(CSS_PATH, "utf8");
    if (process.argv.includes("--check")) {
        const found = findHardCoded(css);
        if (found.length) {
            console.error(`landing.css hard-codes the accent in ${found.length} place(s); run: node scripts/tokenize-landing-accent.mjs`);
            for (const { line, text } of found.slice(0, 10)) console.error(`  line ${line}: ${text}`);
            process.exit(1);
        }
        console.log("landing.css: accent colour is fully tokenised");
    } else {
        const next = tokenize(css);
        if (next === css) console.log("landing.css already tokenised, nothing to do");
        else { writeFileSync(CSS_PATH, next); console.log(`landing.css rewritten (${findHardCoded(next).length} hard-coded accent uses left)`); }
    }
}
