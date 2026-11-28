// Academies: an organization groups workspaces. Attribution (workspaces.organization_id) is set
// once, when the workspace is created, and can never change afterwards (enforced by a trigger).
// Existing workspaces are untouched: both new columns are nullable and nothing is backfilled.
//
// Touches exactly:
//   organizations (new table + unique slug index)
//   workspaces.organization_id / attributed_at (new, nullable) + partial index
//   function + trigger workspaces_attribution_immutable
exports.up = (pgm) => {
    pgm.sql(`
        CREATE TABLE IF NOT EXISTS "organizations" (
            "id"            TEXT PRIMARY KEY,
            "slug"          TEXT NOT NULL,
            "name"          TEXT NOT NULL,
            "name_ar"       TEXT,
            "logo_key"      TEXT,
            "logo_dark_key" TEXT,
            "accent_color"  CHAR(7),
            "version"       INTEGER NOT NULL DEFAULT 1,
            "archived_at"   TIMESTAMPTZ,
            "created_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),
            "updated_at"    TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT "organizations_slug_format" CHECK ("slug" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
            CONSTRAINT "organizations_accent_hex"  CHECK ("accent_color" IS NULL OR "accent_color" ~ '^#[0-9A-Fa-f]{6}$')
        );
        CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_key" ON "organizations" ("slug");

        ALTER TABLE "workspaces"
            ADD COLUMN IF NOT EXISTS "organization_id" TEXT REFERENCES "organizations"("id") ON DELETE RESTRICT,
            ADD COLUMN IF NOT EXISTS "attributed_at"   TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS "idx_workspaces_organization"
            ON "workspaces" ("organization_id") WHERE "organization_id" IS NOT NULL;

        CREATE OR REPLACE FUNCTION workspaces_attribution_immutable() RETURNS trigger AS $$
        BEGIN
            IF OLD.organization_id IS NOT NULL AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
                RAISE EXCEPTION 'workspaces.organization_id is permanent once set';
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS workspaces_attribution_immutable ON "workspaces";
        CREATE TRIGGER workspaces_attribution_immutable
            BEFORE UPDATE OF "organization_id" ON "workspaces"
            FOR EACH ROW EXECUTE FUNCTION workspaces_attribution_immutable();
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        DROP TRIGGER IF EXISTS workspaces_attribution_immutable ON "workspaces";
        DROP FUNCTION IF EXISTS workspaces_attribution_immutable();
        DROP INDEX IF EXISTS "idx_workspaces_organization";
        ALTER TABLE "workspaces" DROP COLUMN IF EXISTS "attributed_at", DROP COLUMN IF EXISTS "organization_id";
        DROP TABLE IF EXISTS "organizations";
    `);
};
