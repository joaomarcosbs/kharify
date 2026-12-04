import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TransactionsService } from '../../../../src/modules/cashflow/application/transactions.service';
import { PrismaService } from '../../../../src/common/prisma/prisma.service';

describe('TransactionsService', () => {
  let service: TransactionsService;

  const existing = {
    id: 'tx1',
    organizationId: 'org-1',
    type: 'saida',
    accountId: 'acc-1',
    accountIdDest: null,
    categoryId: null,
    costCenterId: null,
    billId: 'bill-1',
    debtId: null,
    amount: 10,
  };

  const mockPrisma: any = {
    transaction: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      aggregate: jest.fn(),
      groupBy: jest.fn(),
    },
    organization: { findUnique: jest.fn() },
    account: { findFirst: jest.fn() },
    category: { findFirst: jest.fn() },
    costCenter: { findFirst: jest.fn() },
    bill: { findFirst: jest.fn(), update: jest.fn() },
    debt: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  mockPrisma.rls = mockPrisma;
  mockPrisma.$transaction.mockImplementation(async (fn: any) => fn(mockPrisma));

  beforeEach(async () => {
    Object.values(mockPrisma).forEach((v: any) => {
      if (v && typeof v === 'object')
        Object.values(v).forEach((f: any) => f?.mockReset?.());
    });
    mockPrisma.$transaction.mockImplementation(async (fn: any) =>
      fn(mockPrisma),
    );
    mockPrisma.transaction.findFirst.mockResolvedValue(existing);
    mockPrisma.transaction.update.mockImplementation(async ({ data }: any) => ({
      ...existing,
      ...data,
    }));
    mockPrisma.transaction.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
    mockPrisma.bill.findFirst.mockResolvedValue({
      id: 'bill-1',
      amount: 100,
      dueDate: new Date('2099-01-01'),
      status: 'aberta',
    });

    const module = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(TransactionsService);
  });

  it('404 quando a transação não existe nesta organização', async () => {
    mockPrisma.transaction.findFirst.mockResolvedValue(null);
    await expect(service.update('org-1', 'tx1', { amount: 5 })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('recusa conta que não pertence à organização (BOLA)', async () => {
    mockPrisma.account.findFirst.mockResolvedValue(null);
    await expect(
      service.update('org-1', 'tx1', {
        accountId: '11111111-1111-4111-8111-111111111111',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.account.findFirst).toHaveBeenCalledWith({
      where: {
        id: '11111111-1111-4111-8111-111111111111',
        organizationId: 'org-1',
      },
    });
    expect(mockPrisma.transaction.update).not.toHaveBeenCalled();
  });

  it('recusa categoria de outra organização', async () => {
    mockPrisma.category.findFirst.mockResolvedValue(null);
    await expect(
      service.update('org-1', 'tx1', {
        categoryId: '22222222-2222-4222-8222-222222222222',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('transferência exige conta destino e não aceita a mesma conta', async () => {
    await expect(
      service.update('org-1', 'tx1', { type: 'transferencia' as any }),
    ).rejects.toThrow(BadRequestException);
    mockPrisma.account.findFirst.mockResolvedValue({ id: 'acc-1' });
    await expect(
      service.update('org-1', 'tx1', {
        type: 'transferencia' as any,
        accountIdDest: 'acc-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('ao deixar de ser transferência, limpa a conta destino', async () => {
    mockPrisma.transaction.findFirst.mockResolvedValue({
      ...existing,
      type: 'transferencia',
      accountIdDest: 'acc-2',
    });
    await service.update('org-1', 'tx1', { type: 'saida' as any });
    expect(
      mockPrisma.transaction.update.mock.calls[0][0].data.accountIdDest,
    ).toBeNull();
  });

  it('recalcula o status da conta a pagar ao alterar o valor', async () => {
    mockPrisma.transaction.aggregate.mockResolvedValue({
      _sum: { amount: 100 },
    });
    await service.update('org-1', 'tx1', { amount: 100 });
    expect(mockPrisma.bill.update).toHaveBeenCalledWith({
      where: { id: 'bill-1' },
      data: { status: 'paga' },
    });
  });

  it('permite desvincular a conta a pagar enviando null e recalcula a antiga', async () => {
    await service.update('org-1', 'tx1', { billId: null as any });
    expect(
      mockPrisma.transaction.update.mock.calls[0][0].data.billId,
    ).toBeNull();
    expect(mockPrisma.bill.findFirst).toHaveBeenCalled();
  });

  describe('findAll', () => {
    beforeEach(() => mockPrisma.transaction.findMany.mockResolvedValue([]));

    it('sem filtros devolve tudo, só da organização', async () => {
      await service.findAll('org-1');
      const arg = mockPrisma.transaction.findMany.mock.calls[0][0];
      expect(arg.where).toEqual({ organizationId: 'org-1' });
      expect(arg.take).toBeUndefined();
    });

    it('aplica limite, conta (origem ou destino) e busca por texto', async () => {
      await service.findAll('org-1', {
        limit: 5,
        accountId: 'acc-9',
        q: 'mercado',
      });
      const arg = mockPrisma.transaction.findMany.mock.calls[0][0];
      expect(arg.take).toBe(5);
      expect(arg.where.organizationId).toBe('org-1');
      expect(arg.where.OR).toEqual([
        { accountId: 'acc-9' },
        { accountIdDest: 'acc-9' },
      ]);
      expect(arg.where.description).toEqual({
        contains: 'mercado',
        mode: 'insensitive',
      });
    });

    it('filtra pelo mês do ciclo da organização', async () => {
      mockPrisma.organization.findUnique.mockResolvedValue({
        cycleStartDay: 5,
      });
      await service.findAll('org-1', { month: '2026-11' });
      const arg = mockPrisma.transaction.findMany.mock.calls[0][0];
      expect(arg.where.date).toEqual({
        gte: new Date('2026-11-05T00:00:00Z'),
        lt: new Date('2026-12-05T00:00:00Z'),
      });
    });
  });

  describe('months', () => {
    it('agrupa por mês do ciclo, mais recente primeiro, e inclui o mês atual', async () => {
      mockPrisma.organization.findUnique.mockResolvedValue({
        cycleStartDay: 5,
      });
      mockPrisma.transaction.groupBy.mockResolvedValue([
        { date: new Date('2026-10-04T00:00:00Z'), _count: { _all: 2 } },
        { date: new Date('2026-10-05T00:00:00Z'), _count: { _all: 3 } },
        { date: new Date('2026-10-20T00:00:00Z'), _count: { _all: 4 } },
      ]);
      const result = await service.months('org-1');
      const map = new Map(result.map((r) => [r.month, r.count]));
      expect(map.get('2026-09')).toBe(2);
      expect(map.get('2026-10')).toBe(7);
      expect(result.map((r) => r.month)).toEqual(
        [...result.map((r) => r.month)].sort().reverse(),
      );
      expect(result.length).toBeGreaterThanOrEqual(3);
    });
  });
});
