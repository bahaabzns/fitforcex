// The landing page's sections, in render order, as plain data.
//
// LandingPage renders exactly this list (components are looked up by id in LandingPage.js), and the
// Admin editor for academy landing pages builds its section toggles from it. So: adding a section to the
// landing page = one entry here + one line in SECTION_COMPONENTS (LandingPage.js). It then shows up in
// Admin automatically. See docs/landing-contract.md.
//
// This file must stay free of React and component imports so the server tests and Admin can import it.

/**
 * id            stable key; also what an academy's saved config refers to — never rename one.
 * label         shown in Admin.
 * required      true = always rendered, cannot be hidden by an academy.
 * academyDefault whether a brand-new academy's page shows it (FitForce-specific proof stays off).
 * note          shown in Admin next to the toggle when it needs explaining.
 */
export const LANDING_SECTIONS_META = [
    { id: "nav",      label: "Navigation bar",            required: true,  academyDefault: true },
    { id: "hero",     label: "Hero",                      required: true,  academyDefault: true },
    { id: "stats",    label: "Live FitForce numbers",     required: false, academyDefault: false,
        note: "Totals for the whole FitForce platform, so off by default for academies." },
    { id: "problem",  label: "Before / after",            required: false, academyDefault: true },
    { id: "day",      label: "A day with the product",    required: false, academyDefault: true },
    { id: "app",      label: "Try the client app",        required: false, academyDefault: false,
        note: "Interactive FitForce demo. Not available on academy pages yet." },
    { id: "bring",    label: "Bring your own content",    required: false, academyDefault: true },
    { id: "coaches",  label: "FitForce coaches carousel", required: false, academyDefault: false,
        note: "Real FitForce coaches, so off by default for academies." },
    { id: "pricing",  label: "Pricing",                   required: false, academyDefault: true },
    { id: "faq",      label: "FAQ",                       required: false, academyDefault: true },
    { id: "finalCta", label: "Closing call to action",    required: false, academyDefault: true },
    { id: "footer",   label: "Footer",                    required: true,  academyDefault: true },
    { id: "floating", label: "Floating contact button",   required: false, academyDefault: true,
        note: "Hidden automatically while no contact link is set." },
];

export const LANDING_SECTION_IDS = LANDING_SECTIONS_META.map((section) => section.id);

/** Sections the main FitForce landing page shows: all of them. */
export function defaultVisibility() {
    return Object.fromEntries(LANDING_SECTION_IDS.map((id) => [id, true]));
}

/** Sections a brand-new academy page shows. */
export function academyDefaultVisibility() {
    return Object.fromEntries(LANDING_SECTIONS_META.map((section) => [section.id, section.academyDefault]));
}

/**
 * Merges an academy's saved toggles over its defaults. Required sections are always on; unknown ids and
 * non-boolean values in the saved config are ignored, so a bad config can never hide the page.
 */
export function resolveVisibility(saved) {
    const resolved = academyDefaultVisibility();
    for (const section of LANDING_SECTIONS_META) {
        if (section.required) { resolved[section.id] = true; continue; }
        if (saved && typeof saved[section.id] === "boolean") resolved[section.id] = saved[section.id];
    }
    return resolved;
}
