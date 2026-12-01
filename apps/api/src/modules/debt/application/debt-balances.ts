import { PrismaClient } from '@prisma/client';
import { DebtEntity } from '../domain/debt.entity';

/**
 * Current balance of several debts with a single query for all their payments.
 * Payments are the money that left an account toward the debt (`saida` and
 * `transferencia`), replayed in date order so interest is accounted for.
 */
export async function computeDebtBalances(
  db: PrismaClient,
  organizationId: string,
  debts: Array<{
    id: string;
    originalAmount: unknown;
    interestRateMonth: unknown;
  }>,
): Promise<Map<string, number>> {
  const balances = new Map<string, number>();
  if (debts.length === 0) return balances;

  const rows = await db.transaction.findMany({
    where: {
      organizationId,
      isPending: false,
      debtId: { in: debts.map((d) => d.id) },
      type: { in: ['saida', 'transferencia'] },
    },
    select: { debtId: true, amount: true },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  const paymentsByDebt = new Map<string, Array<{ amount: number }>>();
  for (const row of rows) {
    if (!row.debtId) continue;
    const list = paymentsByDebt.get(row.debtId) ?? [];
    list.push({ amount: Number(row.amount) });
    paymentsByDebt.set(row.debtId, list);
  }

  for (const debt of debts) {
    balances.set(
      debt.id,
      DebtEntity.balanceAfterPayments(
        Number(debt.originalAmount),
        Number(debt.interestRateMonth ?? 0),
        paymentsByDebt.get(debt.id) ?? [],
      ),
    );
  }
  return balances;
}
