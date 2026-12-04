import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import {
  CreateTransactionDto,
  ListTransactionsQueryDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';
import { Prisma } from '@prisma/client';
import { cycleMonthKeyOf, monthKey } from '../../../common/utils/month-range';
import { parseMonth } from '../domain/spending-limit';
import { getCycleStartDay } from './cycle';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, dto: CreateTransactionDto) {
    if (dto.type === 'transferencia' && !dto.accountIdDest) {
      throw new BadRequestException(
        'Transfer transactions require an accountIdDest',
      );
    }
    if (dto.type === 'transferencia' && dto.accountId === dto.accountIdDest) {
      throw new BadRequestException('Cannot transfer to the same account');
    }

    await this.validateRelations(organizationId, dto);

    const { date, ...rest } = dto;
    const rlsClient = this.prisma.rls;

    return await rlsClient.$transaction(async (tx) => {
      const transaction = await tx.transaction.create({
        data: {
          ...rest,
          date: new Date(date),
          organizationId,
        },
      });

      if (transaction.billId) {
        await this.updateBillStatus(tx, organizationId, transaction.billId);
      }

      return transaction;
    });
  }

  async findAll(organizationId: string, query: ListTransactionsQueryDto = {}) {
    const { limit, accountId, q, month } = query;
    const range = month
      ? parseMonth(month, await getCycleStartDay(this.prisma, organizationId))
      : null;
    return this.prisma.rls.transaction.findMany({
      where: {
        organizationId,
        ...(range && { date: { gte: range.start, lt: range.end } }),
        ...(accountId && {
          OR: [{ accountId }, { accountIdDest: accountId }],
        }),
        ...(q && { description: { contains: q, mode: 'insensitive' } }),
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      ...(limit && { take: limit }),
      include: {
        account: true,
        accountDest: true,
        category: true,
        costCenter: true,
      },
    });
  }

  /**
   * Budget months ("YYYY-MM") that have transactions, newest first, with how many each
   * has. The current month is always listed so the picker has somewhere to open.
   */
  async months(organizationId: string) {
    const startDay = await getCycleStartDay(this.prisma, organizationId);
    const rows = await this.prisma.rls.transaction.groupBy({
      by: ['date'],
      where: { organizationId },
      _count: { _all: true },
    });
    const counts = new Map<string, number>();
    for (const row of rows) {
      const key = cycleMonthKeyOf(row.date, startDay);
      counts.set(key, (counts.get(key) ?? 0) + row._count._all);
    }
    const current = monthKey(0, new Date(), undefined, startDay);
    if (!counts.has(current)) counts.set(current, 0);
    return [...counts.entries()]
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => b.month.localeCompare(a.month));
  }

  async update(organizationId: string, id: string, dto: UpdateTransactionDto) {
    const existing = await this.prisma.rls.transaction.findFirst({
      where: { id, organizationId },
    });
    if (!existing) throw new NotFoundException('Transaction not found');

    // Final state after the update; `undefined` keeps the stored value, `null` clears it.
    const pick = <T>(
      incoming: T | null | undefined,
      current: T | null,
    ): T | null => (incoming === undefined ? current : incoming);

    const type = dto.type ?? existing.type;
    const accountId = dto.accountId ?? existing.accountId;
    const accountIdDest =
      type === 'transferencia'
        ? pick(dto.accountIdDest, existing.accountIdDest)
        : null;

    if (type === 'transferencia' && !accountIdDest) {
      throw new BadRequestException(
        'Transfer transactions require an accountIdDest',
      );
    }
    if (type === 'transferencia' && accountId === accountIdDest) {
      throw new BadRequestException('Cannot transfer to the same account');
    }

    // Every referenced entity must belong to this organization (only check what is being set).
    await this.validateRelations(organizationId, {
      accountId: dto.accountId,
      accountIdDest:
        accountIdDest && accountIdDest !== existing.accountIdDest
          ? accountIdDest
          : undefined,
      categoryId: dto.categoryId ?? undefined,
      costCenterId: dto.costCenterId ?? undefined,
      billId: dto.billId ?? undefined,
      debtId: dto.debtId ?? undefined,
    });

    const data: Prisma.TransactionUncheckedUpdateInput = {
      type,
      accountId,
      accountIdDest,
      categoryId: pick(dto.categoryId, existing.categoryId),
      costCenterId: pick(dto.costCenterId, existing.costCenterId),
      billId: pick(dto.billId, existing.billId),
      debtId: pick(dto.debtId, existing.debtId),
    };
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.date) data.date = new Date(dto.date);
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.origin !== undefined) data.origin = dto.origin;

    return this.prisma.rls.$transaction(async (tx) => {
      const updated = await tx.transaction.update({ where: { id }, data });

      // Amount or bill link may have changed: refresh status of the old and the new bill.
      const billIds = new Set(
        [existing.billId, updated.billId].filter((b): b is string => !!b),
      );
      for (const billId of billIds) {
        await this.updateBillStatus(tx, organizationId, billId);
      }
      return updated;
    });
  }

  async remove(organizationId: string, id: string) {
    const rlsClient = this.prisma.rls;

    return await rlsClient.$transaction(async (tx) => {
      const transaction = await tx.transaction.findFirst({
        where: { id, organizationId },
      });
      if (!transaction) throw new NotFoundException('Transaction not found');

      await tx.transaction.delete({ where: { id } });

      if (transaction.billId) {
        await this.updateBillStatus(tx, organizationId, transaction.billId);
      }
    });
  }

  private async validateRelations(
    organizationId: string,
    dto: Partial<CreateTransactionDto>,
  ) {
    if (dto.accountId) {
      const acc = await this.prisma.rls.account.findFirst({
        where: { id: dto.accountId, organizationId },
      });
      if (!acc)
        throw new BadRequestException(
          'Source account not found in this organization',
        );
    }

    if (dto.accountIdDest) {
      const accDest = await this.prisma.rls.account.findFirst({
        where: { id: dto.accountIdDest, organizationId },
      });
      if (!accDest)
        throw new BadRequestException(
          'Destination account not found in this organization',
        );
    }

    if (dto.categoryId) {
      const cat = await this.prisma.rls.category.findFirst({
        where: { id: dto.categoryId, organizationId },
      });
      if (!cat)
        throw new BadRequestException(
          'Category not found in this organization',
        );
    }

    if (dto.costCenterId) {
      const cc = await this.prisma.rls.costCenter.findFirst({
        where: { id: dto.costCenterId, organizationId },
      });
      if (!cc)
        throw new BadRequestException(
          'Cost center not found in this organization',
        );
    }

    if (dto.billId) {
      const bill = await this.prisma.rls.bill.findFirst({
        where: { id: dto.billId, organizationId },
      });
      if (!bill)
        throw new BadRequestException('Bill not found in this organization');
    }

    if (dto.debtId) {
      const debt = await this.prisma.rls.debt.findFirst({
        where: { id: dto.debtId, organizationId },
      });
      if (!debt)
        throw new BadRequestException('Debt not found in this organization');
    }
  }

  private async updateBillStatus(
    tx: Prisma.TransactionClient,
    organizationId: string,
    billId: string,
  ) {
    const bill = await tx.bill.findFirst({
      where: { id: billId, organizationId },
    });
    if (!bill) return;

    const aggregate = await tx.transaction.aggregate({
      where: { billId, organizationId, isPending: false },
      _sum: { amount: true },
    });

    const totalPaid = Number(aggregate._sum.amount || 0);
    const billAmount = Number(bill.amount);

    let newStatus: 'aberta' | 'parcial' | 'paga' | 'atrasada' = 'aberta';

    if (totalPaid >= billAmount) {
      newStatus = 'paga';
    } else if (totalPaid > 0) {
      newStatus = 'parcial';
    } else {
      newStatus = new Date(bill.dueDate) < new Date() ? 'atrasada' : 'aberta';
    }

    if (bill.status !== newStatus) {
      await tx.bill.update({
        where: { id: billId },
        data: { status: newStatus },
      });
    }
  }
}
