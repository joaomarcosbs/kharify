export interface AmortizationRow {
  monthIndex: number;
  paymentAmount: number;
  interestPaid: number;
  principalPaid: number;
  remainingBalance: number;
}

export class DebtEntity {
  /**
   * Outstanding balance after replaying the payments in chronological order.
   *
   * Each payment first accrues one month of interest on the current balance
   * (`monthlyInterestRate` is a fraction: 0.05 = 5%), then the full amount paid is
   * deducted. Anything beyond the interest therefore amortizes the principal, including
   * extra payments; a payment smaller than the interest makes the balance grow.
   * Without a rate this is simply `original - sum(payments)`. Never returns less than 0.
   *
   * Limitation: it accrues one period per payment and ignores late or skipped months.
   */
  static balanceAfterPayments(
    originalAmount: number,
    monthlyInterestRate: number,
    payments: Array<{ amount: number }>,
  ): number {
    const rate = monthlyInterestRate > 0 ? monthlyInterestRate : 0;
    let remaining = originalAmount;
    for (const payment of payments) {
      if (remaining <= 0) break;
      remaining = remaining * (1 + rate) - payment.amount;
    }
    return Math.round(Math.max(0, remaining) * 100) / 100;
  }

  static simulateByTargetMonths(
    currentBalance: number,
    monthlyInterestRate: number,
    targetMonths: number,
  ): AmortizationRow[] {
    const table: AmortizationRow[] = [];

    if (currentBalance <= 0 || targetMonths <= 0) return table;

    // Se a taxa for 0, é uma divisão simples
    if (monthlyInterestRate <= 0) {
      const pmt = currentBalance / targetMonths;
      let remaining = currentBalance;
      for (let i = 1; i <= targetMonths; i++) {
        remaining = Math.max(0, remaining - pmt);
        table.push({
          monthIndex: i,
          paymentAmount: pmt,
          interestPaid: 0,
          principalPaid: pmt,
          remainingBalance: remaining,
        });
      }
      return table;
    }

    // Fórmula da Tabela Price (PMT)
    const pmt =
      currentBalance *
      (monthlyInterestRate /
        (1 - Math.pow(1 + monthlyInterestRate, -targetMonths)));

    let remaining = currentBalance;
    for (let i = 1; i <= targetMonths; i++) {
      const interestPaid = remaining * monthlyInterestRate;
      let principalPaid = pmt - interestPaid;

      // Ajuste na última parcela por questões de float
      if (i === targetMonths || remaining - principalPaid < 0.01) {
        principalPaid = remaining;
      }

      remaining -= principalPaid;

      table.push({
        monthIndex: i,
        paymentAmount: principalPaid + interestPaid,
        interestPaid,
        principalPaid,
        remainingBalance: Math.max(0, remaining),
      });
    }

    return table;
  }

  static simulateByBonusPayment(
    currentBalance: number,
    monthlyInterestRate: number,
    baseInstallment: number,
    extraMonthlyPayment: number,
  ): AmortizationRow[] {
    const table: AmortizationRow[] = [];
    if (currentBalance <= 0) return table;

    const totalPmt = baseInstallment + extraMonthlyPayment;
    let remaining = currentBalance;
    let monthIndex = 1;

    // Proteção de loop infinito se o PMT for menor ou igual ao banco de juros inicial
    if (totalPmt <= remaining * monthlyInterestRate) {
      throw new Error(
        'Payment amount covers less than initial interest. Debt will never be paid off.',
      );
    }

    while (remaining > 0.01 && monthIndex <= 1200) {
      // Safety cap of 100 years
      const interestPaid = remaining * monthlyInterestRate;
      let principalPaid = totalPmt - interestPaid;

      if (principalPaid > remaining) {
        principalPaid = remaining;
      }

      remaining -= principalPaid;

      table.push({
        monthIndex,
        paymentAmount: principalPaid + interestPaid,
        interestPaid,
        principalPaid,
        remainingBalance: Math.max(0, remaining),
      });

      monthIndex++;
    }

    return table;
  }
}
