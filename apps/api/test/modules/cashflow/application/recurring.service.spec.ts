import { ConflictException, NotFoundException } from '@nestjs/common';
import { RecurringService } from '../../../../src/modules/cashflow/application/recurring.service';
import { todayUtcDate } from '../../../../src/common/utils/month-range';

/** Posted monthly charges ending last month, relative to the real "today". */
function monthlyCharges(description: string, amount: number, months = 5) {
  const today = todayUtcDate();
  return Array.from({ length: months }, (_, i) => ({
    id: `${description}-${i}`,
    description,
    type: 'saida',
    amount,
    date: new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1 - i, 5),
    ),
    categoryId: 'cat-1',
    installmentTotal: null,
  }));
}

describe('RecurringService', () => {
  const rls: any = {
    transaction: { findMany: jest.fn() },
    bill: { findMany: jest.fn(), create: jest.fn() },
    recurringDismissal: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
    },
    category: { findMany: jest.fn() },
  };
  const service = new RecurringService({ rls } as any);
  const netflix = { key: 'netflix com', type: 'saida' as any };

  beforeEach(() => {
    jest.resetAllMocks();
    rls.category.findMany.mockResolvedValue([{ id: 'cat-1', name: 'Lazer' }]);
    rls.bill.findMany.mockResolvedValue([]);
    rls.recurringDismissal.findMany.mockResolvedValue([]);
    rls.transaction.findMany.mockResolvedValue(
      monthlyCharges('NETFLIX.COM', 20.9),
    );
  });

  it('suggests detected series, flagging fixed expenses as subscriptions', async () => {
    const [item] = await service.list('org');
    expect(item).toMatchObject({
      key: 'netflix com',
      status: 'suggested',
      kind: 'fixed',
      expectedAmount: 20.9,
      isSubscription: true,
      categoryName: 'Lazer',
      dismissalId: null,
    });
  });

  it('only reads posted transactions (no pending, no card payments)', async () => {
    await service.list('org');
    expect(rls.transaction.findMany.mock.calls[0][0].where).toMatchObject({
      organizationId: 'org',
      isPending: false,
      isCardPayment: false,
    });
  });

  it('filters by direction', async () => {
    expect(await service.list('org', { type: 'entrada' })).toEqual([]);
    expect(await service.list('org', { type: 'saida' })).toHaveLength(1);
  });

  it('hides what is already registered as a recurring bill', async () => {
    rls.bill.findMany.mockResolvedValue([
      {
        type: 'pagar',
        amount: 20.9,
        description: 'Netflix',
        recurrence: 'mensal',
      },
    ]);
    expect(await service.list('org')).toEqual([]);
  });

  it('still suggests when the similar bill is a one-off or has another amount', async () => {
    rls.bill.findMany.mockResolvedValue([
      {
        type: 'pagar',
        amount: 20.9,
        description: 'Netflix',
        recurrence: 'nenhuma',
      },
      {
        type: 'pagar',
        amount: 90,
        description: 'Netflix',
        recurrence: 'mensal',
      },
    ]);
    expect(await service.list('org')).toHaveLength(1);
  });

  it('hides dismissed suggestions unless asked', async () => {
    rls.recurringDismissal.findMany.mockResolvedValue([
      { id: 'd1', type: 'saida', key: 'netflix com' },
    ]);
    expect(await service.list('org')).toEqual([]);
    const [item] = await service.list('org', { includeDismissed: true });
    expect(item).toMatchObject({ status: 'dismissed', dismissalId: 'd1' });
  });

  it('confirming creates a monthly bill from server-side detection', async () => {
    rls.bill.create.mockResolvedValue({ id: 'b1' });
    await service.confirm('org', netflix);

    const data = rls.bill.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      organizationId: 'org',
      type: 'pagar',
      amount: 20.9,
      status: 'aberta',
      recurrence: 'mensal',
      description: 'NETFLIX.COM',
      categoryId: 'cat-1',
    });
    expect(data.dueDate.getTime()).toBeGreaterThanOrEqual(
      todayUtcDate().getTime(),
    );
    expect(data.dueDate.getUTCDate()).toBe(5);
    expect(rls.recurringDismissal.deleteMany).toHaveBeenCalled();
  });

  it('income suggestions become "receber" bills', async () => {
    rls.transaction.findMany.mockResolvedValue(
      monthlyCharges('Salário mensal', 5000, 4).map((t) => ({
        ...t,
        type: 'entrada',
      })),
    );
    rls.bill.create.mockResolvedValue({ id: 'b2' });
    await service.confirm('org', {
      key: 'salario mensal',
      type: 'entrada' as any,
    });
    expect(rls.bill.create.mock.calls[0][0].data.type).toBe('receber');
  });

  it('does not create a duplicate bill', async () => {
    rls.bill.findMany.mockResolvedValue([
      {
        type: 'pagar',
        amount: 20.9,
        description: 'Netflix',
        recurrence: 'mensal',
      },
    ]);
    await expect(service.confirm('org', netflix)).rejects.toThrow(
      ConflictException,
    );
    expect(rls.bill.create).not.toHaveBeenCalled();
  });

  it('404s when confirming or dismissing something not detected', async () => {
    await expect(
      service.dismiss('org', { key: 'nada', type: 'saida' as any }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.confirm('org', { key: 'nada', type: 'saida' as any }),
    ).rejects.toThrow(NotFoundException);
    expect(rls.recurringDismissal.upsert).not.toHaveBeenCalled();
    expect(rls.bill.create).not.toHaveBeenCalled();
  });

  it('dismisses and restores', async () => {
    rls.recurringDismissal.upsert.mockResolvedValue({ id: 'd1' });
    await service.dismiss('org', netflix);
    expect(rls.recurringDismissal.upsert.mock.calls[0][0].create).toEqual({
      organizationId: 'org',
      type: 'saida',
      key: 'netflix com',
    });

    rls.recurringDismissal.findFirst.mockResolvedValue({ id: 'd1' });
    await service.restore('org', 'd1');
    expect(rls.recurringDismissal.delete).toHaveBeenCalledWith({
      where: { id: 'd1' },
    });

    rls.recurringDismissal.findFirst.mockResolvedValue(null);
    await expect(service.restore('org', 'x')).rejects.toThrow(
      NotFoundException,
    );
  });
});
