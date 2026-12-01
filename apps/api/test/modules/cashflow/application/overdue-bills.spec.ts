import { markOverdueBills } from '../../../../src/modules/cashflow/application/overdue-bills';
import { todayUtcDate } from '../../../../src/common/utils/month-range';

describe('markOverdueBills', () => {
  it('só marca como atrasadas as contas abertas com vencimento antes de hoje, da organização', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    await markOverdueBills({ bill: { updateMany } } as any, 'org-1');

    const arg = updateMany.mock.calls[0][0];
    expect(arg.where.organizationId).toBe('org-1');
    expect(arg.where.status).toBe('aberta'); // parcial/paga nunca são sobrescritas
    expect(arg.where.dueDate.lt).toEqual(todayUtcDate());
    expect(arg.data).toEqual({ status: 'atrasada' });
  });
});

describe('todayUtcDate', () => {
  it('usa a data local do fuso, não a de UTC', () => {
    const now = new Date('2026-12-01T01:00:00Z'); // 30/11 22:00 em São Paulo
    expect(todayUtcDate(now, 'America/Sao_Paulo').toISOString()).toBe(
      '2026-11-30T00:00:00.000Z',
    );
    expect(todayUtcDate(now, 'UTC').toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
  });
});
