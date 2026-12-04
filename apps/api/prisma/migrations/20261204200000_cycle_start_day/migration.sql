-- Day of the month a budget month starts on (e.g. 5 = from the 5th to the 4th).
ALTER TABLE "organizations"
  ADD COLUMN "cycle_start_day" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT "organizations_cycle_start_day_check" CHECK ("cycle_start_day" BETWEEN 1 AND 28);
