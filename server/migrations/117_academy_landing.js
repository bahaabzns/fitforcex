// Academy landing pages: one row per academy holding the content config of its public landing page.
//
// Touches exactly:
//   organization_landing_pages (new table)
//
// No row, or `published` NULL, means "never customised": the academy's page renders the FitForce
// defaults. `draft` is what an admin is editing; `published` is what visitors see. Publishing copies
// draft -> published. Both are validated JSON (see src/lib/landingConfig.ts), size-limited here as a
// last line of defence.
exports.up = (pgm) => {
    pgm.sql(`
        CREATE TABLE IF NOT EXISTS "organization_landing_pages" (
            "organization_id"   TEXT PRIMARY KEY REFERENCES "organizations"("id") ON DELETE CASCADE,
            "draft"             JSONB NOT NULL DEFAULT '{}'::jsonb,
            "published"         JSONB,
            "version"           INTEGER NOT NULL DEFAULT 1,
            "published_version" INTEGER,
            "published_at"      TIMESTAMPTZ,
            "updated_by"        TEXT,
            "created_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
            "updated_at"        TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT "organization_landing_draft_size"     CHECK (octet_length("draft"::text) <= 200000),
            CONSTRAINT "organization_landing_published_size" CHECK ("published" IS NULL OR octet_length("published"::text) <= 200000)
        );
    `);
};

exports.down = (pgm) => {
    pgm.sql(`DROP TABLE IF EXISTS "organization_landing_pages";`);
};
