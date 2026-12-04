import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SpendingLimitsService } from '../../../../src/modules/cashflow/application/spending-limits.service';

describe('SpendingLimitsService', () => {
  const rls: any = {
    costCenter: { findFirst: jest.fn() },
    category: { findFirst: jest.fn() },
    spendingLimit: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    transaction: { aggregate: jest.fn() },
  };
  const organization = { findUnique: jest.fn() };
  const service = new SpendingLimitsService({ rls, organization } as any);

  beforeEach(() => jest.resetAllMocks());

  it('requires a cost center or a category', async () => {
    await expect(service.create('org', { monthlyAmount: 100 })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects unknown cost centers and income categories', async () => {
    rls.costCenter.findFirst.mockResolvedValue(null);
    await expect(
      service.create('org', { costCenterId: 'cc', monthlyAmount: 100 }),
    ).rejects.toThrow(NotFoundException);

    rls.category.findFirst.mockResolvedValue({ id: 'c', kind: 'receita' });
    await expect(
      service.create('org', { categoryId: 'c', monthlyAmount: 100 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a duplicated combination', async () => {
    rls.category.findFirst.mockResolvedValue({ id: 'c', kind: 'despesa' });
    rls.spendingLimit.findFirst.mockResolvedValue({ id: 'existing' });
    await expect(
      service.create('org', { categoryId: 'c', monthlyAmount: 100 }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates a limit for the cost center + category pair', async () => {
    rls.costCenter.findFirst.mockResolvedValue({ id: 'cc' });
    rls.category.findFirst.mockResolvedValue({ id: 'c', kind: 'despesa' });
    rls.spendingLimit.findFirst.mockResolvedValue(null);
    rls.spendingLimit.create.mockResolvedValue({ id: 'new' });
    await service.create('org', {
      costCenterId: 'cc',
      categoryId: 'c',
      monthlyAmount: 400,
    });
    expect(rls.spendingLimit.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org',
        costCenterId: 'cc',
        categoryId: 'c',
        monthlyAmount: 400,
      },
    });
  });

  it('computes status from posted expenses, filtered by the limit target', async () => {
    rls.spendingLimit.findMany.mockResolvedValue([
      {
        id: 'l1',
        costCenterId: 'cc',
        categoryId: null,
        monthlyAmount: 500,
        costCenter: { name: 'Casa' },
        category: null,
      },
    ]);
    rls.transaction.aggregate.mockResolvedValue({ _sum: { amount: 450 } });
    organization.findUnique.mockResolvedValue({ cycleStartDay: 1 });

    const [row] = await service.status('org', '2026-11');

    expect(row).toMatchObject({
      id: 'l1',
      costCenterName: 'Casa',
      categoryName: null,
      spent: 450,
      percent: 90,
      state: 'warning',
    });
    const where = rls.transaction.aggregate.mock.calls[0][0].where;
    expect(where).toMatchObject({
      type: 'saida',
      isPending: false,
      isCardPayment: false,
      costCenterId: 'cc',
      date: {
        gte: new Date('2026-11-01T00:00:00Z'),
        lt: new Date('2026-12-01T00:00:00Z'),
      },
    });
    expect(where.categoryId).toBeUndefined();
  });

  it('uses the organization cycle start day for the month window', async () => {
    rls.spendingLimit.findMany.mockResolvedValue([
      {
        id: 'l1',
        costCenterId: null,
        categoryId: 'c',
        monthlyAmount: 500,
        costCenter: null,
        category: { name: 'Mercado' },
      },
    ]);
    rls.transaction.aggregate.mockResolvedValue({ _sum: { amount: 10 } });
    organization.findUnique.mockResolvedValue({ cycleStartDay: 5 });

    await service.status('org', '2026-11');

    expect(rls.transaction.aggregate.mock.calls[0][0].where.date).toEqual({
      gte: new Date('2026-11-05T00:00:00Z'),
      lt: new Date('2026-12-05T00:00:00Z'),
    });
  });

  it('404s when updating a limit that does not exist', async () => {
    rls.spendingLimit.findFirst.mockResolvedValue(null);
    await expect(
      service.update('org', 'x', { monthlyAmount: 10 }),
    ).rejects.toThrow(NotFoundException);
  });
});
