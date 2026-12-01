/**
 * Integration test for tenant isolation (Row Level Security) against a real Postgres.
 * Run with `npm run test:rls` (spins up a throwaway container) — it is skipped otherwise.
 *
 * RLS_ADMIN_URL: owner/superuser connection (seeding only)
 * RLS_APP_URL:   unprivileged `kharify_app` connection (what the API uses)
 */
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../../src/common/prisma/prisma.service';

const ADMIN_URL = process.env.RLS_ADMIN_URL;
const APP_URL = process.env.RLS_APP_URL;
const describeDb = ADMIN_URL && APP_URL ? describe : describe.skip;

describeDb('Tenant isolation (RLS)', () => {
  let admin: PrismaClient;
  let adminPool: Pool;
  let app: PrismaService;
  let store: Record<string, any> = {};
  const fakeCls: any = {
    get: (k: string) => store[k],
    set: (k: string, v: any) => (store[k] = v),
    run: async (fn: () => Promise<any>) => {
      const prev = store;
      store = {};
      try {
        return await fn();
      } finally {
        store = prev;
      }
    },
  };

  const ids: Record<'A' | 'B', Record<string, string>> = { A: {}, B: {} };

  const seed = async (key: 'A' | 'B') => {
    const org = await admin.organization.create({
      data: { name: `Org ${key}`, type: 'pessoal' },
    });
    const account = await admin.account.create({
      data: {
        organizationId: org.id,
        name: `Conta ${key}`,
        type: 'conta',
        initialBalance: 100,
        initialBalanceDate: new Date(),
      },
    });
    await admin.category.create({
      data: {
        organizationId: org.id,
        name: `Cat ${key}`,
        kind: 'despesa',
        groupType: 'essencial',
      },
    });
    await admin.costCenter.create({
      data: { organizationId: org.id, name: `CC ${key}`, type: 'area' },
    });
    await admin.bill.create({
      data: {
        organizationId: org.id,
        type: 'pagar',
        amount: 10,
        dueDate: new Date(),
        status: 'aberta',
      },
    });
    await admin.debt.create({
      data: {
        organizationId: org.id,
        name: `Dívida ${key}`,
        originalAmount: 500,
        startDate: new Date(),
        status: 'ativa',
      },
    });
    await admin.transaction.create({
      data: {
        organizationId: org.id,
        type: 'entrada',
        accountId: account.id,
        amount: 5,
        date: new Date(),
      },
    });
    await admin.auditLog.create({
      data: { organizationId: org.id, tableName: 'accounts', action: 'INSERT' },
    });
    await admin.pluggyItem.create({
      data: {
        organizationId: org.id,
        pluggyItemId: `item-${key}-${Date.now()}`,
        connectorId: 1,
        connectorName: 'Banco',
      },
    });
    ids[key] = { org: org.id, account: account.id };
  };

  // One accessor per RLS-protected model, so the same checks run for every table.
  const models: Array<[string, (c: any) => any]> = [
    ['accounts', (c) => c.account],
    ['categories', (c) => c.category],
    ['cost_centers', (c) => c.costCenter],
    ['bills', (c) => c.bill],
    ['debts', (c) => c.debt],
    ['transactions', (c) => c.transaction],
    ['audit_logs', (c) => c.auditLog],
    ['pluggy_items', (c) => c.pluggyItem],
  ];

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: ADMIN_URL });
    admin = new PrismaClient({ adapter: new PrismaPg(adminPool as any) });
    await seed('A');
    await seed('B');

    process.env.DATABASE_URL = APP_URL;
    app = new PrismaService(fakeCls);
    await app.onModuleInit();
  });

  afterAll(async () => {
    await app?.onModuleDestroy();
    await admin?.organization.deleteMany({
      where: { id: { in: [ids.A.org, ids.B.org] } },
    });
    await admin?.$disconnect();
    await adminPool?.end();
  });

  beforeEach(() => {
    store = {};
  });

  it('o usuário da API não é superuser nem ignora RLS', async () => {
    const rows: any[] =
      await app.$queryRaw`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it.each(models)(
    '%s: dentro de uma organização só enxerga as linhas dela, mesmo sem filtro no código',
    async (_n, pick) => {
      store.organizationId = ids.A.org;
      const rows = await pick(app.rls).findMany();
      expect(rows.length).toBe(1);
      expect(rows.every((r: any) => r.organizationId === ids.A.org)).toBe(true);
    },
  );

  it.each(models)(
    '%s: sem organização no contexto não enxerga nada (falha fechada)',
    async (_n, pick) => {
      const rows = await pick(app).findMany();
      expect(rows).toHaveLength(0);
    },
  );

  it('não permite gravar linha de outra organização (WITH CHECK)', async () => {
    store.organizationId = ids.A.org;
    await expect(
      app.rls.account.create({
        data: {
          organizationId: ids.B.org,
          name: 'Invasora',
          type: 'conta',
          initialBalance: 0,
          initialBalanceDate: new Date(),
        },
      }),
    ).rejects.toThrow();
  });

  it('não permite alterar nem apagar dados de outra organização', async () => {
    store.organizationId = ids.A.org;
    const upd = await app.rls.account.updateMany({
      where: { id: ids.B.account },
      data: { name: 'Hackeada' },
    });
    const del = await app.rls.account.deleteMany({
      where: { id: ids.B.account },
    });
    expect(upd.count).toBe(0);
    expect(del.count).toBe(0);
    const stillThere = await admin.account.findUnique({
      where: { id: ids.B.account },
    });
    expect(stillThere?.name).toBe('Conta B');
  });

  it('audit_logs é somente-inserção para a API: não altera nem apaga', async () => {
    store.organizationId = ids.A.org;
    await app.rls.auditLog.create({
      data: {
        organizationId: ids.A.org,
        tableName: 'accounts',
        action: 'UPDATE',
      },
    });
    const upd = await app.rls.auditLog.updateMany({
      data: { tableName: 'adulterado' },
    });
    const del = await app.rls.auditLog.deleteMany({});
    expect(upd.count).toBe(0);
    expect(del.count).toBe(0);
    expect(await app.rls.auditLog.count()).toBeGreaterThanOrEqual(2);
  });

  it('transação interativa (como em transactions.service) continua isolada e enxerga o contexto', async () => {
    store.organizationId = ids.A.org;
    const result = await app.rls.$transaction(async (tx) => {
      const created = await tx.transaction.create({
        data: {
          organizationId: ids.A.org,
          type: 'saida',
          accountId: ids.A.account,
          amount: 7,
          date: new Date(),
        },
      });
      const visible = await tx.transaction.findMany();
      const foreignAccount = await tx.account.findFirst({
        where: { id: ids.B.account },
      });
      return { created, visible, foreignAccount };
    });
    expect(result.created.organizationId).toBe(ids.A.org);
    expect(result.visible.length).toBeGreaterThanOrEqual(2);
    expect(
      result.visible.every((t: any) => t.organizationId === ids.A.org),
    ).toBe(true);
    expect(result.foreignAccount).toBeNull();
  });

  it('resolve a organização de um item Pluggy (webhook) sem contexto prévio', async () => {
    const item = await admin.pluggyItem.findFirstOrThrow({
      where: { organizationId: ids.A.org },
    });
    expect(await app.findPluggyItemOrganization(item.pluggyItemId)).toBe(
      ids.A.org,
    );
    expect(await app.findPluggyItemOrganization('nao-existe')).toBeNull();
  });

  it('runWithOrganization executa o trabalho no contexto da organização', async () => {
    const count = await app.runWithOrganization(ids.B.org, () =>
      app.rls.account.count(),
    );
    expect(count).toBe(1);
    expect(store.organizationId).toBeUndefined();
  });
});
