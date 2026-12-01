import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CategoryRulesService } from '../../application/category-rules.service';
import { CreateCategoryRuleDto } from '../../application/dto/category-rule.dto';
import { OrganizationId } from '../../../../common/decorators/organization.decorator';
import { Roles } from '../../../../common/decorators/roles.decorator';

@Controller('category-rules')
export class CategoryRulesController {
  constructor(private readonly rules: CategoryRulesService) {}

  @Get()
  findAll(@OrganizationId() orgId: string) {
    return this.rules.findAll(orgId);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Post()
  create(@OrganizationId() orgId: string, @Body() dto: CreateCategoryRuleDto) {
    return this.rules.create(orgId, dto);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Post('apply')
  async apply(@OrganizationId() orgId: string) {
    return { categorized: await this.rules.apply(orgId) };
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Delete(':id')
  remove(@OrganizationId() orgId: string, @Param('id') id: string) {
    return this.rules.remove(orgId, id);
  }
}
