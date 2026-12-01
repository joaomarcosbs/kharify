-- Monthly spending limits per cost center, category, or the pair. Purely additive.
CREATE TABLE "spending_limits" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "cost_center_id" UUID,
  "category_id" UUID,
  "monthly_amount" DECIMAL(18,2) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "spending_limits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "spending_limits_target_check" CHECK ("cost_center_id" IS NOT NULL OR "category_id" IS NOT NULL),
  CONSTRAINT "spending_limits_amount_check" CHECK ("monthly_amount" > 0)
);

CREATE INDEX "spending_limits_organization_id_idx" ON "spending_limits"("organization_id");

-- One limit per (cost center, category) combination; NULL counts as "any".
CREATE UNIQUE INDEX "spending_limits_target_key" ON "spending_limits" (
  "organization_id",
  COALESCE("cost_center_id", '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE("category_id", '00000000-0000-0000-0000-000000000000'::uuid)
);

ALTER TABLE "spending_limits"
  ADD CONSTRAINT "spending_limits_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "spending_limits_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "cost_centers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "spending_limits_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spending_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spending_limits" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation_policy ON "spending_limits"
  FOR ALL
  USING (organization_id = current_org_id())
  WITH CHECK (organization_id = current_org_id());
