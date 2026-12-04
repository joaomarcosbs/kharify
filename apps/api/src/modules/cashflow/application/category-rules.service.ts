import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { CreateCategoryRuleDto } from './dto/category-rule.dto';
import { categorizeUncategorized } from './categorization';

@Injectable()
export class CategoryRulesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, dto: CreateCategoryRuleDto) {
    const category = await this.prisma.rls.category.findFirst({
      where: { id: dto.categoryId, organizationId },
    });
    if (!category) throw new NotFoundException('Category not found');

    if (dto.costCenterId) {
      const costCenter = await this.prisma.rls.costCenter.findFirst({
        where: { id: dto.costCenterId, organizationId },
      });
      if (!costCenter) throw new NotFoundException('Cost center not found');
    }

    const rule = await this.prisma.rls.categoryRule.create({
      data: {
        organizationId,
        pattern: dto.pattern.trim(),
        categoryId: dto.categoryId,
        costCenterId: dto.costCenterId ?? null,
        transactionType: dto.transactionType ?? null,
      },
    });
    const categorized = await this.apply(organizationId);
    return { ...rule, categorized };
  }

  findAll(organizationId: string) {
    return this.prisma.rls.categoryRule.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async remove(organizationId: string, id: string) {
    const rule = await this.prisma.rls.categoryRule.findFirst({
      where: { id, organizationId },
    });
    if (!rule) throw new NotFoundException('Rule not found');
    await this.prisma.rls.categoryRule.delete({ where: { id } });
  }

  /** Categorizes every transaction that still has no category; returns how many. */
  async apply(organizationId: string): Promise<number> {
    return categorizeUncategorized(this.prisma.rls, organizationId);
  }
}
