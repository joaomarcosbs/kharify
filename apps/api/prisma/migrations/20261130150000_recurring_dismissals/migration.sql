-- Recurring payments now live in fixed income/expenses (bills): confirming a suggestion
-- creates a bill. Only "this is not recurring" decisions need their own table.
-- recurring_series was introduced minutes earlier and never held confirmed data.
DROP TABLE "recurring_series";
DROP TYPE "RecurringStatus";

CREATE TABLE "recurring_dismissals" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "type" "TransactionType" NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recurring_dismissals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recurring_dismissals_organization_id_type_key_key" ON "recurring_dismissals"("organization_id", "type", "key");

ALTER TABLE "recurring_dismissals"
  ADD CONSTRAINT "recurring_dismissals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "recurring_dismissals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_dismissals" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation_policy ON "recurring_dismissals"
  FOR ALL
  USING (organization_id = current_org_id())
  WITH CHECK (organization_id = current_org_id());
