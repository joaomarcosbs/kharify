import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { computeHealthScore } from '../domain/health-score';
import { computeAccountBalances } from './account-balances';
import { markOverdueBills } from './overdue-bills';
import { cycleRanges } from './cycle';
import { computeDebtBalances } from '../../debt/application/debt-balances';

/**
 * Reporting rules:
 *  - Income = `entrada`, expense = `saida`. Transfers between own accounts are neither.
 *  - Account balances still include transfers (out of the source, into the destination).
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(organizationId: string) {
    const db = this.prisma.rls;
    const [{ start, end }] = await cycleRanges(this.prisma, organizationId, 1);

    // 1. Total balance (grouped queries shared with the accounts list).
    const accounts = await db.account.findMany({ where: { organizationId } });
    const balances = await computeAccountBalances(db, organizationId, accounts);
    let totalBalance = 0;
    for (const value of balances.values()) totalBalance += value;

    // 2. Current month income and expense (transfers excluded).
    const [monthlyIncomeAgg, monthlyExpenseAgg] = await Promise.all([
      db.transaction.aggregate({
        where: {
          organizationId,
          isCardPayment: false,
          isPending: false,
          type: 'entrada',
          date: { gte: start, lt: end },
        },
        _sum: { amount: true },
      }),
      db.transaction.aggregate({
        where: {
          organizationId,
          isCardPayment: false,
          isPending: false,
          type: 'saida',
          date: { gte: start, lt: end },
        },
        _sum: { amount: true },
      }),
    ]);
    const monthlyIncome = Number(monthlyIncomeAgg._sum.amount || 0);
    const monthlyExpense = Number(monthlyExpenseAgg._sum.amount || 0);

    // 3. Pending bills (open bills past their due date are marked overdue first)
    await markOverdueBills(db, organizationId);
    const pendingBills = await db.bill.findMany({
      where: {
        organizationId,
        status: { in: ['aberta', 'atrasada', 'parcial'] },
      },
    });
    const pendingBillsTotal = pendingBills.reduce(
      (sum, b) => sum + Number(b.amount),
      0,
    );
    const pendingBillsCount = pendingBills.length;

    // 4. Debt balances (payments replayed with interest, one query for all debts)
    const debts = await db.debt.findMany({
      where: { organizationId, status: 'ativa' },
    });
    const debtBalances = await computeDebtBalances(db, organizationId, debts);
    let totalDebtBalance = 0;
    for (const balance of debtBalances.values()) totalDebtBalance += balance;

    const healthScore = computeHealthScore({
      monthlyIncome,
      monthlyExpense,
      totalBalance,
      totalDebtBalance,
    });

    return {
      totalBalance,
      monthlyIncome,
      monthlyExpense,
      pendingBillsTotal,
      pendingBillsCount,
      totalDebtBalance,
      healthScore,
    };
  }

  async getCashflowMonthly(organizationId: string) {
    const ranges = await cycleRanges(this.prisma, organizationId, 6);
    const from = ranges[0].start;
    const to = ranges[ranges.length - 1].end;

    // One query for the whole window, bucketed by month below.
    const rows = await this.prisma.rls.transaction.groupBy({
      by: ['date', 'type'],
      where: {
        organizationId,
        isCardPayment: false,
        isPending: false,
        type: { in: ['entrada', 'saida'] },
        date: { gte: from, lt: to },
      },
      _sum: { amount: true },
    });

    return ranges.map(({ start, end, label }) => {
      let income = 0;
      let expense = 0;
      for (const r of rows) {
        if (r.date >= start && r.date < end) {
          const value = Number(r._sum.amount ?? 0);
          if (r.type === 'entrada') income += value;
          else expense += value;
        }
      }
      return { month: label, income, expense };
    });
  }

  async getCategoryBreakdown(organizationId: string) {
    const db = this.prisma.rls;
    const [{ start, end }] = await cycleRanges(this.prisma, organizationId, 1);

    const rows = await db.transaction.groupBy({
      by: ['categoryId'],
      where: {
        organizationId,
        isCardPayment: false,
        isPending: false,
        type: 'saida',
        date: { gte: start, lt: end },
      },
      _sum: { amount: true },
    });

    const ids = rows
      .map((r) => r.categoryId)
      .filter((id): id is string => !!id);
    const categories = ids.length
      ? await db.category.findMany({
          where: { organizationId, id: { in: ids } },
        })
      : [];
    const names = new Map(categories.map((c) => [c.id, c.name]));

    return rows
      .map((r) => ({
        id: r.categoryId || 'uncategorized',
        name: (r.categoryId && names.get(r.categoryId)) || 'Sem Categoria',
        amount: Number(r._sum.amount ?? 0),
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  async getCostCenterBreakdown(organizationId: string) {
    const db = this.prisma.rls;
    const [{ start, end }] = await cycleRanges(this.prisma, organizationId, 1);

    const rows = await db.transaction.groupBy({
      by: ['costCenterId', 'type'],
      where: {
        organizationId,
        isCardPayment: false,
        isPending: false,
        type: { in: ['entrada', 'saida'] },
        date: { gte: start, lt: end },
      },
      _sum: { amount: true },
    });

    const ids = [
      ...new Set(
        rows.map((r) => r.costCenterId).filter((id): id is string => !!id),
      ),
    ];
    const centers: Array<{ id: string; name: string; type: string }> =
      ids.length
        ? await db.costCenter.findMany({
            where: { organizationId, id: { in: ids } },
          })
        : [];
    const byId = new Map(centers.map((c) => [c.id, c] as const));

    const result = new Map<
      string,
      {
        id: string;
        name: string;
        type?: string;
        income: number;
        expense: number;
      }
    >();
    for (const r of rows) {
      const id = r.costCenterId || 'general';
      const cc = r.costCenterId ? byId.get(r.costCenterId) : undefined;
      const entry = result.get(id) ?? {
        id,
        name: cc?.name || 'Geral',
        type: cc?.type,
        income: 0,
        expense: 0,
      };
      const value = Number(r._sum.amount ?? 0);
      if (r.type === 'entrada') entry.income += value;
      else entry.expense += value;
      result.set(id, entry);
    }
    return Array.from(result.values());
  }
}
