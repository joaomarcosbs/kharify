export interface HealthScoreInput {
  monthlyIncome: number;
  monthlyExpense: number;
  totalBalance: number;
  totalDebtBalance: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Financial health score, 0-100, composed only from the financial data of the month:
 *  - Savings (40): share of the income that was not spent.
 *  - Reserve (30): balance measured in months of expenses (6 months = full points).
 *  - Debt    (30): total debt relative to one year of income (no debt = full points).
 *
 * Returns 0 when there is no financial data at all.
 */
export function computeHealthScore(input: HealthScoreInput): number {
  const { monthlyIncome, monthlyExpense, totalBalance, totalDebtBalance } =
    input;

  const hasFinancialData =
    totalBalance !== 0 ||
    monthlyIncome !== 0 ||
    monthlyExpense !== 0 ||
    totalDebtBalance !== 0;
  if (!hasFinancialData) return 0;

  const savingsScore =
    monthlyIncome > 0
      ? clamp01((monthlyIncome - monthlyExpense) / monthlyIncome) * 40
      : 0;
  const reserveScore =
    monthlyExpense > 0
      ? clamp01(totalBalance / (monthlyExpense * 6)) * 30
      : totalBalance > 0
        ? 30
        : 0;
  const debtScore =
    monthlyIncome > 0
      ? (1 - clamp01(totalDebtBalance / (monthlyIncome * 12))) * 30
      : totalDebtBalance === 0
        ? 30
        : 0;

  return Math.round(savingsScore + reserveScore + debtScore);
}
