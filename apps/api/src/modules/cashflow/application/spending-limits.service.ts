import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { monthRange } from '../../../common/utils/month-range';
import { getCycleStartDay } from './cycle';
import { limitStatus, parseMonth } from '../domain/spending-limit';
import {
  CreateSpendingLimitDto,
  UpdateSpendingLimitDto,
} from './dto/spending-limit.dto';

@Injectable()
export class SpendingLimitsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, dto: CreateSpendingLimitDto) {
    const db = this.prisma.rls;
    if (!dto.costCenterId && !dto.categoryId) {
      throw new BadRequestException(
        'Informe um centro de custos, uma categoria ou ambos.',
      );
    }
    if (dto.costCenterId) {
      const cc = await db.costCenter.findFirst({
        where: { id: dto.costCenterId, organizationId },
      });
      if (!cc) throw new NotFoundException('Cost center not found');
    }
    if (dto.categoryId) {
      const category = await db.category.findFirst({
        where: { id: dto.categoryId, organizationId },
      });
      if (!category) throw new NotFoundException('Category not found');
      if (category.kind !== 'despesa') {
        throw new BadRequestException(
          'Limites só se aplicam a categorias de despesa.',
        );
      }
    }
    const duplicate = await db.spendingLimit.findFirst({
      where: {
        organizationId,
        costCenterId: dto.costCenterId ?? null,
        categoryId: dto.categoryId ?? null,
      },
    });
    if (duplicate) {
      throw new ConflictException('Já existe um limite para essa combinação.');
    }
    return db.spendingLimit.create({
      data: {
        organizationId,
        costCenterId: dto.costCenterId ?? null,
        categoryId: dto.categoryId ?? null,
        monthlyAmount: dto.monthlyAmount,
      },
    });
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateSpendingLimitDto,
  ) {
    await this.findOne(organizationId, id);
    return this.prisma.rls.spendingLimit.update({
      where: { id },
      data: { monthlyAmount: dto.monthlyAmount },
    });
  }

  async remove(organizationId: string, id: string) {
    await this.findOne(organizationId, id);
    await this.prisma.rls.spendingLimit.delete({ where: { id } });
  }

  private async findOne(organizationId: string, id: string) {
    const limit = await this.prisma.rls.spendingLimit.findFirst({
      where: { id, organizationId },
    });
    if (!limit) throw new NotFoundException('Spending limit not found');
    return limit;
  }

  /**
   * Every limit with how much was spent in the month ("YYYY-MM", default: current).
   * Spending = posted expenses (no pending, no card-invoice payments), filtered by the
   * limit's cost center and/or category.
   */
  async status(organizationId: string, month?: string) {
    const db = this.prisma.rls;
    const startDay = await getCycleStartDay(this.prisma, organizationId);
    const range =
      parseMonth(month, startDay) ??
      monthRange(0, new Date(), undefined, startDay);

    const limits = await db.spendingLimit.findMany({
      where: { organizationId },
      include: { costCenter: true, category: true },
      orderBy: { createdAt: 'asc' },
    });

    return Promise.all(
      limits.map(async (limit) => {
        const sum = await db.transaction.aggregate({
          where: {
            organizationId,
            type: 'saida',
            isCardPayment: false,
            isPending: false,
            date: { gte: range.start, lt: range.end },
            ...(limit.costCenterId ? { costCenterId: limit.costCenterId } : {}),
            ...(limit.categoryId ? { categoryId: limit.categoryId } : {}),
          },
          _sum: { amount: true },
        });
        return {
          id: limit.id,
          costCenterId: limit.costCenterId,
          costCenterName: limit.costCenter?.name ?? null,
          categoryId: limit.categoryId,
          categoryName: limit.category?.name ?? null,
          ...limitStatus(
            Number(sum._sum.amount ?? 0),
            Number(limit.monthlyAmount),
          ),
        };
      }),
    );
  }
}
