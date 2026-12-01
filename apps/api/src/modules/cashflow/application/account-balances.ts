import { PrismaClient } from '@prisma/client';

type GroupedRow = { _sum: { amount: unknown } } & Record<string, unknown>;

function sumBy(rows: GroupedRow[], key: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const id = row[key];
    if (typeof id === 'string') {
      map.set(id, (map.get(id) ?? 0) + Number(row._sum.amount ?? 0));
    }
  }
  return map;
}

/**
 * Current balance of several accounts using three grouped queries in total
 * (instead of three per account):
 *   initial balance + incomes + transfers received - expenses - transfers sent.
 */
export async function computeAccountBalances(
  db: PrismaClient,
  organizationId: string,
  accounts: Array<{ id: string; initialBalance: unknown }>,
): Promise<Map<string, number>> {
  if (accounts.length === 0) return new Map();

  const [incomes, outflows, transfersIn] = await Promise.all([
    db.transaction.groupBy({
      by: ['accountId'],
      where: { organizationId, isPending: false, type: 'entrada' },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ['accountId'],
      where: {
        organizationId,
        isPending: false,
        type: { in: ['saida', 'transferencia'] },
      },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ['accountIdDest'],
      where: {
        organizationId,
        isPending: false,
        type: 'transferencia',
        accountIdDest: { not: null },
      },
      _sum: { amount: true },
    }),
  ]);

  const inMap = sumBy(incomes as GroupedRow[], 'accountId');
  const outMap = sumBy(outflows as GroupedRow[], 'accountId');
  const transferInMap = sumBy(transfersIn as GroupedRow[], 'accountIdDest');

  const balances = new Map<string, number>();
  for (const account of accounts) {
    balances.set(
      account.id,
      Number(account.initialBalance) +
        (inMap.get(account.id) ?? 0) +
        (transferInMap.get(account.id) ?? 0) -
        (outMap.get(account.id) ?? 0),
    );
  }
  return balances;
}
