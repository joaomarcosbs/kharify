import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import axios from 'axios';
import { PluggyService } from '../../../../src/modules/cashflow/application/pluggy.service';
import { PrismaService } from '../../../../src/common/prisma/prisma.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('PluggyService', () => {
  let service: PluggyService;

  const mockItem = {
    id: 'item-uuid-1',
    organizationId: 'org-1',
    pluggyItemId: 'pluggy-item-123',
    connectorId: 2,
    connectorName: 'Nubank',
    status: 'UPDATED',
    lastSyncedAt: new Date(),
  };

  const mockPrisma: any = {
    pluggyItem: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn(),
    },
    account: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    transaction: {
      createMany: jest.fn(),
      aggregate: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
    },
  };
  mockPrisma.rls = mockPrisma;
  mockPrisma.findPluggyItemOrganization = jest.fn();
  mockPrisma.runWithOrganization = jest.fn(
    (_org: string, fn: () => Promise<any>) => fn(),
  );

  const ENV_KEYS = [
    'PLUGGY_MOCK',
    'PLUGGY_CLIENT_ID',
    'PLUGGY_CLIENT_SECRET',
    'PLUGGY_WEBHOOK_SECRET',
  ];
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(() => ENV_KEYS.forEach((k) => (savedEnv[k] = process.env[k])));
  afterAll(() =>
    ENV_KEYS.forEach((k) =>
      savedEnv[k] === undefined
        ? delete process.env[k]
        : (process.env[k] = savedEnv[k]),
    ),
  );

  beforeEach(async () => {
    jest.resetAllMocks();
    ENV_KEYS.forEach((k) => delete process.env[k]);

    mockPrisma.pluggyItem.findFirst.mockResolvedValue(mockItem);
    mockPrisma.pluggyItem.findUnique.mockResolvedValue(null);
    mockPrisma.pluggyItem.create.mockResolvedValue(mockItem);
    mockPrisma.pluggyItem.update.mockResolvedValue(mockItem);
    mockPrisma.account.findFirst.mockResolvedValue(null);
    mockPrisma.account.create.mockResolvedValue({ id: 'acc-1' });
    mockPrisma.account.update.mockResolvedValue({ id: 'acc-1' });
    mockPrisma.transaction.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.transaction.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
    mockPrisma.transaction.findMany.mockResolvedValue([]);
    mockPrisma.transaction.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.transaction.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PluggyService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<PluggyService>(PluggyService);
  });

  describe('credentials', () => {
    it('falha com erro claro quando não há credenciais nem PLUGGY_MOCK', async () => {
      await expect(service.createConnectToken('org-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('usa dados de teste apenas com PLUGGY_MOCK=true', async () => {
      process.env.PLUGGY_MOCK = 'true';
      const res = await service.createConnectToken('org-1');
      expect(res.sandbox).toBe(true);
    });

    it('não cai para mock quando a autenticação na Pluggy falha', async () => {
      process.env.PLUGGY_CLIENT_ID = 'id';
      process.env.PLUGGY_CLIENT_SECRET = 'secret';
      mockedAxios.post.mockRejectedValueOnce({ message: 'unauthorized' });
      await expect(service.createConnectToken('org-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('registerItem (mock explícito)', () => {
    it('registra o item e sincroniza com idempotência (createMany + skipDuplicates)', async () => {
      process.env.PLUGGY_MOCK = 'true';

      const res: any = await service.registerItem('org-1', {
        itemId: 'pluggy-item-123',
        connectorName: 'Nubank',
      });

      expect(res.sync.success).toBe(true);
      expect(mockPrisma.pluggyItem.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.transaction.createMany).toHaveBeenCalledWith(
        expect.objectContaining({ skipDuplicates: true }),
      );
    });

    it('recusa item já vinculado a outra organização', async () => {
      process.env.PLUGGY_MOCK = 'true';
      mockPrisma.pluggyItem.findUnique.mockResolvedValueOnce({
        ...mockItem,
        organizationId: 'org-2',
      });

      await expect(
        service.registerItem('org-1', { itemId: 'pluggy-item-123' }),
      ).rejects.toThrow(ConflictException);
      expect(mockPrisma.pluggyItem.update).not.toHaveBeenCalled();
    });
  });

  describe('syncItem (API real)', () => {
    beforeEach(() => {
      process.env.PLUGGY_CLIENT_ID = 'id';
      process.env.PLUGGY_CLIENT_SECRET = 'secret';
      mockedAxios.post.mockResolvedValue({ data: { apiKey: 'key' } });
    });

    const mockGet = (routes: Record<string, any>) =>
      mockedAxios.get.mockImplementation(async (url: string, cfg: any) => {
        // Pluggy v2 cursor pagination: the first call has no `after`, the next ones follow `next`.
        if (url.includes('/v2/transactions')) {
          const after = new URL(url, 'https://x.test').searchParams.get(
            'after',
          );
          return routes.transactions(after, url);
        }
        if (url.endsWith('/transactions'))
          throw new Error(
            'This endpoint is deprecated. Use GET /v2/transactions with cursor pagination instead.',
          );
        if (url.endsWith('/accounts')) return { data: routes.accounts };
        return { data: routes.item };
      });

    it('importa todas as páginas e reconcilia o saldo com o do banco', async () => {
      const pages: any = {
        first: {
          data: {
            results: [{ id: 't1', type: 'DEBIT', amount: -10 }],
            next: '?accountId=pa1&after=CURSOR-2',
          },
        },
        'CURSOR-2': {
          data: {
            results: [{ id: 't2', type: 'CREDIT', amount: 50 }],
            next: null,
          },
        },
      };
      mockGet({
        item: { status: 'UPDATED', connector: { name: 'Nubank' } },
        accounts: {
          results: [
            {
              id: 'pa1',
              type: 'BANK',
              subtype: 'CHECKING_ACCOUNT',
              name: 'Conta',
              balance: 1000,
            },
          ],
        },
        transactions: (after: string | null) => pages[after ?? 'first'],
      });
      // net das transações locais = 40 (entrada 50 - saída 10)
      mockPrisma.transaction.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 50 } })
        .mockResolvedValueOnce({ _sum: { amount: 10 } })
        .mockResolvedValueOnce({ _sum: { amount: 0 } });

      const res = await service.syncItem('org-1', 'pluggy-item-123');

      expect(res.success).toBe(true);
      const data = mockPrisma.transaction.createMany.mock.calls[0][0].data;
      expect(data.map((t: any) => t.pluggyTransactionId)).toEqual(['t1', 't2']);
      expect(data[0]).toMatchObject({ type: 'saida', amount: 10 });
      expect(data[1]).toMatchObject({ type: 'entrada', amount: 50 });
      // initialBalance = 1000 - 40
      expect(mockPrisma.account.update).toHaveBeenLastCalledWith({
        where: { id: 'acc-1' },
        data: { initialBalance: 960 },
      });
    });

    it('cartão de crédito: saldo devedor vira saldo negativo', async () => {
      mockGet({
        item: { status: 'UPDATED' },
        accounts: {
          results: [
            { id: 'pc1', type: 'CREDIT', subtype: 'CREDIT_CARD', balance: 300 },
          ],
        },
        transactions: () => ({ data: { results: [], next: null } }),
      });

      await service.syncItem('org-1', 'pluggy-item-123');

      expect(mockPrisma.account.create.mock.calls[0][0].data.type).toBe(
        'cartao',
      );
      expect(mockPrisma.account.update).toHaveBeenLastCalledWith({
        where: { id: 'acc-1' },
        data: { initialBalance: -300 },
      });
    });

    it('marca LOGIN_ERROR e não importa nada quando o item está com erro', async () => {
      mockGet({
        item: { status: 'LOGIN_ERROR' },
        accounts: {},
        transactions: () => ({ data: {} }),
      });

      await expect(
        service.syncItem('org-1', 'pluggy-item-123'),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.pluggyItem.update).toHaveBeenCalledWith({
        where: { id: mockItem.id },
        data: { status: 'LOGIN_ERROR' },
      });
      expect(mockPrisma.transaction.createMany).not.toHaveBeenCalled();
    });

    const cardAccount = {
      id: 'card-1',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      name: 'ultraviolet-black',
      number: '1234',
      balance: 300,
      creditData: {
        brand: 'MASTERCARD',
        level: 'BLACK',
        creditLimit: 5000,
        availableCreditLimit: 4700,
        balanceDueDate: '2026-11-12T00:00:00.000Z',
        minimumPayment: 50,
      },
    };
    const bankAccount = {
      id: 'bank-1',
      type: 'BANK',
      subtype: 'CHECKING_ACCOUNT',
      name: 'Nu Pagamentos S.A.',
      marketingName: 'Conta Nu',
      balance: 100,
    };

    const mockTwoAccounts = (cardTx: any[], bankTx: any[]) =>
      mockGet({
        item: { status: 'UPDATED' },
        accounts: { results: [bankAccount, cardAccount] },
        transactions: (_after: string | null, url: string) => ({
          data: {
            results: url.includes('card-1') ? cardTx : bankTx,
            next: null,
          },
        }),
      });

    it('importa as pendentes marcadas como pendentes e remove só as que deixaram de ser pendentes', async () => {
      mockTwoAccounts(
        [
          {
            id: 'p1',
            type: 'DEBIT',
            amount: 30,
            date: '2026-11-20',
            status: 'PENDING',
          },
          {
            id: 'ok',
            type: 'DEBIT',
            amount: 10,
            date: '2026-11-01',
            status: 'POSTED',
          },
        ],
        [],
      );

      await service.syncItem('org-1', 'pluggy-item-123');

      const rows = mockPrisma.transaction.createMany.mock.calls
        .map((c: any) => c[0].data)
        .flat();
      const flag = (id: string) =>
        rows.find((r: any) => r.pluggyTransactionId === id).isPending;
      expect(flag('p1')).toBe(true);
      expect(flag('ok')).toBe(false);

      // pending rows no longer pending (posted under another id / cancelled) are removed
      const cardDelete = mockPrisma.transaction.deleteMany.mock.calls
        .map((c: any) => c[0].where)
        .find((w: any) => w.pluggyTransactionId?.notIn?.includes('p1'));
      expect(cardDelete).toMatchObject({
        origin: 'open_finance',
        isPending: true,
        pluggyTransactionId: { notIn: ['p1'] },
      });
    });

    it('o saldo reconciliado ignora as pendentes (o banco já as inclui no saldo informado)', async () => {
      mockTwoAccounts([], []);

      await service.syncItem('org-1', 'pluggy-item-123');

      const wheres = mockPrisma.transaction.aggregate.mock.calls.map(
        (c: any) => c[0].where,
      );
      expect(wheres.length).toBeGreaterThan(0);
      expect(wheres.every((w: any) => w.isPending === false)).toBe(true);
    });

    it('cartão: nome amigável, limite/vencimento e dados de fatura e parcela', async () => {
      mockTwoAccounts(
        [
          {
            id: 'buy',
            type: 'DEBIT',
            amount: 90,
            date: '2026-11-01',
            status: 'POSTED',
            creditCardMetadata: {
              billForecastDate: '2026-12',
              installmentNumber: 3,
              totalInstallments: 12,
            },
          },
        ],
        [],
      );

      await service.syncItem('org-1', 'pluggy-item-123');

      const cardCreateCall = mockPrisma.account.create.mock.calls
        .map((c: any) => c[0].data)
        .find((d: any) => d.pluggyAccountId === 'card-1');
      expect(cardCreateCall).toMatchObject({
        name: 'Mastercard Black ••••1234',
        type: 'cartao',
        creditLimit: 5000,
        availableCreditLimit: 4700,
        minimumPayment: 50,
        cardBrand: 'MASTERCARD',
        cardLast4: '1234',
      });
      const bankCreateCall = mockPrisma.account.create.mock.calls
        .map((c: any) => c[0].data)
        .find((d: any) => d.pluggyAccountId === 'bank-1');
      expect(bankCreateCall.name).toBe('Conta Nu');

      const rows = mockPrisma.transaction.createMany.mock.calls
        .map((c: any) => c[0].data)
        .flat();
      expect(rows[0]).toMatchObject({
        invoiceMonth: '2026-12',
        installmentNumber: 3,
        installmentTotal: 12,
        isCardPayment: false,
      });
    });

    it('marca o pagamento de fatura nos dois lados (cartão e conta corrente)', async () => {
      mockTwoAccounts(
        [
          {
            id: 'c-pay',
            type: 'CREDIT',
            amount: -500,
            date: '2026-11-10',
            status: 'POSTED',
            operationType: 'PAGAMENTO_FATURA',
          },
        ],
        [
          {
            id: 'b-pay',
            type: 'DEBIT',
            amount: -500,
            date: '2026-11-09',
            status: 'POSTED',
          },
          {
            id: 'b-pix',
            type: 'DEBIT',
            amount: -20,
            date: '2026-11-09',
            status: 'POSTED',
          },
        ],
      );

      await service.syncItem('org-1', 'pluggy-item-123');

      const rows = mockPrisma.transaction.createMany.mock.calls
        .map((c: any) => c[0].data)
        .flat();
      const flag = (id: string) =>
        rows.find((r: any) => r.pluggyTransactionId === id).isCardPayment;
      expect(flag('c-pay')).toBe(true);
      expect(flag('b-pay')).toBe(true);
      expect(flag('b-pix')).toBe(false);
    });

    it('preenche os novos campos em linhas já importadas por versão anterior', async () => {
      mockTwoAccounts(
        [
          {
            id: 'c-pay',
            type: 'CREDIT',
            amount: -500,
            date: '2026-11-10',
            status: 'POSTED',
            operationType: 'PAGAMENTO_FATURA',
          },
        ],
        [],
      );
      mockPrisma.transaction.findMany.mockImplementation(
        async ({ where }: any) =>
          where.pluggyTransactionId?.in?.includes('c-pay')
            ? [
                {
                  id: 'row-1',
                  pluggyTransactionId: 'c-pay',
                  invoiceMonth: null,
                  installmentNumber: null,
                  installmentTotal: null,
                  isCardPayment: false,
                },
              ]
            : [],
      );

      await service.syncItem('org-1', 'pluggy-item-123');

      expect(mockPrisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'row-1' },
        data: expect.objectContaining({ isCardPayment: true }),
      });
    });

    it('não sobrescreve o nome que o usuário editou', async () => {
      mockPrisma.account.findFirst.mockImplementation(async ({ where }: any) =>
        where.pluggyAccountId === 'card-1'
          ? { id: 'acc-card', name: 'Meu cartão principal' }
          : null,
      );
      mockTwoAccounts([], []);

      await service.syncItem('org-1', 'pluggy-item-123');

      const updateCall = mockPrisma.account.update.mock.calls.find(
        (c: any) => c[0].where.id === 'acc-card' && c[0].data.name,
      );
      expect(updateCall[0].data.name).toBe('Meu cartão principal');
    });
  });

  describe('handleWebhook', () => {
    it('fica desabilitado sem PLUGGY_WEBHOOK_SECRET', async () => {
      await expect(
        service.handleWebhook(
          { event: 'item/updated', itemId: 'x' },
          'qualquer',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejeita token inválido', async () => {
      process.env.PLUGGY_WEBHOOK_SECRET = 'segredo';
      await expect(
        service.handleWebhook({ event: 'item/updated', itemId: 'x' }, 'errado'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('aceita token válido e marca erro do item', async () => {
      process.env.PLUGGY_WEBHOOK_SECRET = 'segredo';
      mockPrisma.findPluggyItemOrganization.mockResolvedValueOnce('org-1');
      mockPrisma.runWithOrganization.mockImplementation(
        (_org: string, fn: () => Promise<any>) => fn(),
      );

      const res = await service.handleWebhook(
        { event: 'item/error', itemId: 'pluggy-item-123' },
        'segredo',
      );

      expect(mockPrisma.runWithOrganization).toHaveBeenCalledWith(
        'org-1',
        expect.any(Function),
      );

      expect(res.success).toBe(true);
      expect(mockPrisma.pluggyItem.update).toHaveBeenCalledWith({
        where: { id: mockItem.id },
        data: { status: 'ERROR' },
      });
    });
  });
});
