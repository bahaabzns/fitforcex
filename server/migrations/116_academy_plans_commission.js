// Academies, phase 2: per-academy plan sets and commission.
//
// Touches exactly:
//   plan_variations.is_public (new, default TRUE = today's behaviour: every variation stays public)
//   organizations.plans_mode / commission_percent / commission_months (new, defaults keep an academy
//     on the public plans with no commission; commission_months NULL = lifetime)
//   organization_plan_variations (new) — which variations an academy in 'custom' mode offers
//   organization_commission_entries (new) — one row per collected payment, rate snapshotted
//   organization_payouts (new) — manual transfers to an academy
exports.up = (pgm) => {
    pgm.sql(`
        ALTER TABLE "plan_variations" ADD COLUMN IF NOT EXISTS "is_public" BOOLEAN NOT NULL DEFAULT TRUE;

        ALTER TABLE "organizations"
            ADD COLUMN IF NOT EXISTS "plans_mode"         TEXT NOT NULL DEFAULT 'public',
            ADD COLUMN IF NOT EXISTS "commission_percent" NUMERIC(5,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "commission_months"  INTEGER;
        ALTER TABLE "organizations"
            ADD CONSTRAINT "organizations_plans_mode"       CHECK ("plans_mode" IN ('public', 'custom')),
            ADD CONSTRAINT "organizations_commission_pct"   CHECK ("commission_percent" BETWEEN 0 AND 100),
            ADD CONSTRAINT "organizations_commission_months" CHECK ("commission_months" IS NULL OR "commission_months" > 0);

        CREATE TABLE IF NOT EXISTS "organization_plan_variations" (
            "organization_id" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
            "variation_id"    TEXT NOT NULL REFERENCES "plan_variations"("id") ON DELETE CASCADE,
            "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
            PRIMARY KEY ("organization_id", "variation_id")
        );
        CREATE INDEX IF NOT EXISTS "idx_org_plan_variations_variation" ON "organization_plan_variations" ("variation_id");

        -- One row per collected payment. The rate is snapshotted so later rate edits never rewrite history.
        -- Deliberately no cascade from the payment or the workspace: financial history must survive them.
        CREATE TABLE IF NOT EXISTS "organization_commission_entries" (
            "id"                TEXT PRIMARY KEY,
            "organization_id"   TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE RESTRICT,
            "workspace_id"      TEXT REFERENCES "workspaces"("id") ON DELETE SET NULL,
            "payment_id"        TEXT UNIQUE REFERENCES "workspace_payments"("id") ON DELETE SET NULL,
            "base_amount"       NUMERIC(10,2) NOT NULL,
            "currency"          TEXT NOT NULL,
            "rate_percent"      NUMERIC(5,2) NOT NULL,
            "commission_amount" NUMERIC(10,2) NOT NULL,
            "paid_at"           TIMESTAMPTZ NOT NULL,
            "voided_at"         TIMESTAMPTZ,
            "created_at"        TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS "idx_org_commission_org_paid" ON "organization_commission_entries" ("organization_id", "paid_at");

        -- Manual transfers made to an academy. A statement is the month's entries minus its payouts.
        CREATE TABLE IF NOT EXISTS "organization_payouts" (
            "id"              TEXT PRIMARY KEY,
            "organization_id" TEXT NOT NULL REFERENCES "organizations"("id") ON DELETE RESTRICT,
            "period_month"    DATE NOT NULL CHECK (EXTRACT(DAY FROM "period_month") = 1),
            "currency"        TEXT NOT NULL,
            "amount"          NUMERIC(10,2) NOT NULL,
            "transferred_at"  TIMESTAMPTZ NOT NULL,
            "reference"       TEXT,
            "notes"           TEXT,
            "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS "idx_org_payouts_org_period" ON "organization_payouts" ("organization_id", "period_month");
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        DROP TABLE IF EXISTS "organization_payouts";
        DROP TABLE IF EXISTS "organization_commission_entries";
        DROP TABLE IF EXISTS "organization_plan_variations";
        ALTER TABLE "organizations"
            DROP CONSTRAINT IF EXISTS "organizations_commission_months",
            DROP CONSTRAINT IF EXISTS "organizations_commission_pct",
            DROP CONSTRAINT IF EXISTS "organizations_plans_mode";
        ALTER TABLE "organizations"
            DROP COLUMN IF EXISTS "commission_months",
            DROP COLUMN IF EXISTS "commission_percent",
            DROP COLUMN IF EXISTS "plans_mode";
        ALTER TABLE "plan_variations" DROP COLUMN IF EXISTS "is_public";
    `);
};
