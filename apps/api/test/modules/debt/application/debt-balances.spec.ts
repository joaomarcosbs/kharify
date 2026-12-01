import { computeDebtBalances } from '../../../../src/modules/debt/application/debt-balances';

describe('computeDebtBalances', () => {
  it('busca todos os pagamentos de uma vez, em ordem de data, só saídas/transferências da organização', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { debtId: 'd1', amount: 550 },
      { debtId: 'd1', amount: 550 },
      { debtId: 'd2', amount: 100 },
    ]);
    const db = { transaction: { findMany } } as any;

    const balances = await computeDebtBalances(db, 'org-1', [
      { id: 'd1', originalAmount: 1000, interestRateMonth: 0.1 },
      { id: 'd2', originalAmount: 500, interestRateMonth: null },
      { id: 'd3', originalAmount: 70, interestRateMonth: 0.02 },
    ]);

    expect(findMany).toHaveBeenCalledTimes(1);
    const arg = findMany.mock.calls[0][0];
    expect(arg.where.organizationId).toBe('org-1');
    expect(arg.where.debtId).toEqual({ in: ['d1', 'd2', 'd3'] });
    expect(arg.where.type).toEqual({ in: ['saida', 'transferencia'] });
    expect(arg.orderBy[0]).toEqual({ date: 'asc' });
    expect(balances.get('d1')).toBe(55);
    expect(balances.get('d2')).toBe(400);
    expect(balances.get('d3')).toBe(70); // sem pagamentos
  });

  it('sem dívidas não consulta o banco', async () => {
    const findMany = jest.fn();
    const balances = await computeDebtBalances(
      { transaction: { findMany } } as any,
      'org-1',
      [],
    );
    expect(balances.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});
