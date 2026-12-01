-- Credit card details on accounts (all optional) and invoice data on transactions.
-- Purely additive: existing rows keep working (new columns are NULL / false).
ALTER TABLE "accounts"
  ADD COLUMN "credit_limit" DECIMAL(18,2),
  ADD COLUMN "available_credit_limit" DECIMAL(18,2),
  ADD COLUMN "bill_due_date" DATE,
  ADD COLUMN "minimum_payment" DECIMAL(18,2),
  ADD COLUMN "card_brand" TEXT,
  ADD COLUMN "card_level" TEXT,
  ADD COLUMN "card_last4" TEXT;

ALTER TABLE "transactions"
  ADD COLUMN "invoice_month" VARCHAR(7),
  ADD COLUMN "installment_number" INTEGER,
  ADD COLUMN "installment_total" INTEGER,
  ADD COLUMN "is_card_payment" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "transactions_account_id_invoice_month_idx" ON "transactions"("account_id", "invoice_month");
