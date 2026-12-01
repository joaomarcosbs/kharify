-- Pending (not yet posted) bank transactions are kept so the open card invoice is visible,
-- but flagged so balances and reports can ignore them. Additive: existing rows are posted.
ALTER TABLE "transactions" ADD COLUMN "is_pending" BOOLEAN NOT NULL DEFAULT false;
