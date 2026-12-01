import { computeHealthScore } from '../../../../src/modules/cashflow/domain/health-score';

describe('computeHealthScore', () => {
  it('retorna 0 quando não há nenhum dado financeiro', () => {
    expect(
      computeHealthScore({
        monthlyIncome: 0,
        monthlyExpense: 0,
        totalBalance: 0,
        totalDebtBalance: 0,
      }),
    ).toBe(0);
  });

  it('empatar renda e gasto, sem reserva, não dá nota alta (só os 30 pts de sem dívida)', () => {
    expect(
      computeHealthScore({
        monthlyIncome: 1000,
        monthlyExpense: 1000,
        totalBalance: 0,
        totalDebtBalance: 0,
      }),
    ).toBe(30);
  });

  it('nota máxima: poupa toda a renda, reserva de 6 meses e sem dívida', () => {
    expect(
      computeHealthScore({
        monthlyIncome: 5000,
        monthlyExpense: 0,
        totalBalance: 24000,
        totalDebtBalance: 0,
      }),
    ).toBe(100);
  });

  it('dívida equivalente a um ano de renda zera o componente de dívida', () => {
    expect(
      computeHealthScore({
        monthlyIncome: 1000,
        monthlyExpense: 1000,
        totalBalance: 0,
        totalDebtBalance: 12000,
      }),
    ).toBe(0);
  });

  it('gastar mais do que ganha nunca fica negativo', () => {
    expect(
      computeHealthScore({
        monthlyIncome: 1000,
        monthlyExpense: 3000,
        totalBalance: -500,
        totalDebtBalance: 50000,
      }),
    ).toBe(0);
  });

  it('é monotônico: poupar mais nunca piora a nota', () => {
    const base = {
      monthlyIncome: 5000,
      totalBalance: 1000,
      totalDebtBalance: 3000,
    };
    const a = computeHealthScore({ ...base, monthlyExpense: 4800 });
    const b = computeHealthScore({ ...base, monthlyExpense: 4200 });
    expect(b).toBeGreaterThanOrEqual(a);
  });
});
