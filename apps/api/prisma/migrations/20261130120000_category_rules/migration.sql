-- Pluggy's own category on each transaction, plus user-defined categorization rules.
-- Additive: existing rows keep working (new column is NULL).
ALTER TABLE "transactions" ADD COLUMN "pluggy_category" TEXT;

CREATE TABLE "category_rules" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "pattern" TEXT NOT NULL,
  "transaction_type" "TransactionType",
  "category_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "category_rules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "category_rules_organization_id_idx" ON "category_rules"("organization_id");

ALTER TABLE "category_rules"
  ADD CONSTRAINT "category_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "category_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "category_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "category_rules" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation_policy ON "category_rules"
  FOR ALL
  USING (organization_id = current_org_id())
  WITH CHECK (organization_id = current_org_id());
