import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../../../../src/modules/cashflow/application/accounts.service';
import { PrismaService } from '../../../../src/common/prisma/prisma.service';

describe('AccountsService', () => {
  let service: AccountsService;

  // Fake aggregate response
  const mockAggregate = jest.fn();
  const mockGroupBy = jest.fn();
  const mockFindMany = jest.fn();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsService,
        {
          provide: PrismaService,
          useValue: {
            rls: {
              account: {
                findFirst: jest.fn().mockResolvedValue({
                  id: 'acc-1',
                  name: 'Teste',
                  type: 'conta',
                  initialBalance: 1000,
                  initialBalanceDate: new Date(),
                }),
                findMany: mockFindMany,
                findUnique: jest.fn().mockResolvedValue({
                  id: 'acc-1',
                  name: 'Teste',
                  type: 'conta',
                  initialBalance: 1000,
                  initialBalanceDate: new Date(),
                }),
              },
              transaction: {
                aggregate: mockAggregate,
                groupBy: mockGroupBy,
              },
            },
          },
        },
      ],
    }).compile();

    service = module.get<AccountsService>(AccountsService);
    mockAggregate.mockClear();
    mockGroupBy.mockReset();
    mockFindMany.mockReset();
  });

  describe('findOne - Saldo Dinamico', () => {
    it('deve somar initialBalance com entradas e abater saídas via aggregator', async () => {
      // Mock para as três queries: incomes, expenses, transfersIn
      mockAggregate
        .mockResolvedValueOnce({ _sum: { amount: 500 } }) // incomes
        .mockResolvedValueOnce({ _sum: { amount: 200 } }) // expenses
        .mockResolvedValueOnce({ _sum: { amount: 0 } }); // transfersIn

      const account = await service.findOne('org-1', 'acc-1');

      // Calculation: initial(1000) + in(500) + transfers(0) - out(200) = 1300
      expect(account.runtimeBalance).toBe(1300);
      expect(mockAggregate).toHaveBeenCalledTimes(3);
    });
  });

  describe('findAll - saldos sem N+1', () => {
    it('calcula o saldo de todas as contas com 3 consultas agrupadas, não 3 por conta', async () => {
      mockFindMany.mockResolvedValue([
        {
          id: 'a1',
          name: 'A',
          type: 'conta',
          initialBalance: 100,
          initialBalanceDate: new Date(),
        },
        {
          id: 'a2',
          name: 'B',
          type: 'conta',
          initialBalance: 50,
          initialBalanceDate: new Date(),
        },
      ]);
      mockGroupBy
        .mockResolvedValueOnce([{ accountId: 'a1', _sum: { amount: 30 } }]) // entradas
        .mockResolvedValueOnce([
          { accountId: 'a1', _sum: { amount: 10 } },
          { accountId: 'a2', _sum: { amount: 20 } },
        ]) // saídas + transferências enviadas
        .mockResolvedValueOnce([{ accountIdDest: 'a2', _sum: { amount: 5 } }]); // transferências recebidas

      const accounts = await service.findAll('org-1');

      expect(mockGroupBy).toHaveBeenCalledTimes(3);
      // pending (not yet posted) transactions never enter a balance
      mockGroupBy.mock.calls.forEach((call) =>
        expect(call[0].where.isPending).toBe(false),
      );
      expect(mockAggregate).not.toHaveBeenCalled();
      expect(accounts.map((a) => a.runtimeBalance)).toEqual([120, 35]); // 100+30-10 ; 50+5-20
    });
  });

  describe('campos devolvidos pela API', () => {
    it('inclui createdAt (a tela de detalhe quebrava sem ele) e os dados do cartão', async () => {
      const createdAt = new Date('2026-11-27T10:00:00Z');
      mockFindMany.mockResolvedValue([
        {
          id: 'c1',
          name: 'Mastercard Black ••••1234',
          type: 'cartao',
          initialBalance: 0,
          initialBalanceDate: new Date(),
          createdAt,
          creditLimit: '5000.00',
          availableCreditLimit: '3200.50',
          billDueDate: new Date('2026-11-12'),
          minimumPayment: '150.00',
          cardBrand: 'MASTERCARD',
          cardLevel: 'BLACK',
          cardLast4: '1234',
        },
      ]);
      mockGroupBy.mockResolvedValue([]);

      const [card] = await service.findAll('org-1');
      const json = JSON.parse(JSON.stringify(card));

      expect(json.createdAt).toBe(createdAt.toISOString());
      expect(json.creditLimit).toBe(5000);
      expect(json.availableCreditLimit).toBe(3200.5);
      expect(json.minimumPayment).toBe(150);
      expect(json.cardBrand).toBe('MASTERCARD');
      expect(json.cardLast4).toBe('1234');
      expect(json.billDueDate).toBe('2026-11-12T00:00:00.000Z');
    });

    it('contas comuns devolvem os campos de cartão como null, sem quebrar', async () => {
      mockFindMany.mockResolvedValue([
        {
          id: 'a1',
          name: 'Conta',
          type: 'conta',
          initialBalance: 10,
          initialBalanceDate: new Date(),
          createdAt: new Date(),
        },
      ]);
      mockGroupBy.mockResolvedValue([]);

      const [acc] = await service.findAll('org-1');
      expect(acc.creditLimit).toBeNull();
      expect(acc.cardLast4).toBeNull();
      expect(acc.createdAt).toBeInstanceOf(Date);
    });
  });
});
