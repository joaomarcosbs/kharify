import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { SpendingLimitsService } from '../../application/spending-limits.service';
import {
  CreateSpendingLimitDto,
  UpdateSpendingLimitDto,
} from '../../application/dto/spending-limit.dto';
import { OrganizationId } from '../../../../common/decorators/organization.decorator';
import { Roles } from '../../../../common/decorators/roles.decorator';

@Controller('spending-limits')
export class SpendingLimitsController {
  constructor(private readonly limits: SpendingLimitsService) {}

  /** Limits with the amount spent in `month` (YYYY-MM, default current). */
  @Get()
  status(@OrganizationId() orgId: string, @Query('month') month?: string) {
    return this.limits.status(orgId, month);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Post()
  create(@OrganizationId() orgId: string, @Body() dto: CreateSpendingLimitDto) {
    return this.limits.create(orgId, dto);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Patch(':id')
  update(
    @OrganizationId() orgId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSpendingLimitDto,
  ) {
    return this.limits.update(orgId, id, dto);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Delete(':id')
  remove(@OrganizationId() orgId: string, @Param('id') id: string) {
    return this.limits.remove(orgId, id);
  }
}
