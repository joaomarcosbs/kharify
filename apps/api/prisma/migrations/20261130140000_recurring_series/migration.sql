-- Recurring payments/receipts detected from transactions, confirmed or dismissed by the user.
-- Purely additive.
CREATE TYPE "RecurringStatus" AS ENUM ('confirmed', 'dismissed');

CREATE TABLE "recurring_series" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "type" "TransactionType" NOT NULL,
  "description" TEXT NOT NULL,
  "expected_amount" DECIMAL(18,2) NOT NULL,
  "day_of_month" INTEGER NOT NULL,
  "category_id" UUID,
  "status" "RecurringStatus" NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "recurring_series_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recurring_series_day_check" CHECK ("day_of_month" BETWEEN 1 AND 31)
);

CREATE UNIQUE INDEX "recurring_series_organization_id_type_key_key" ON "recurring_series"("organization_id", "type", "key");

ALTER TABLE "recurring_series"
  ADD CONSTRAINT "recurring_series_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "recurring_series_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "recurring_series" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurring_series" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation_policy ON "recurring_series"
  FOR ALL
  USING (organization_id = current_org_id())
  WITH CHECK (organization_id = current_org_id());
