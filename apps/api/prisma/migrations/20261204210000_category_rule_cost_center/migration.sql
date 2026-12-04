-- A categorization rule can also set a cost center on matching transactions.
ALTER TABLE "category_rules" ADD COLUMN "cost_center_id" UUID;

ALTER TABLE "category_rules"
  ADD CONSTRAINT "category_rules_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "cost_centers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
