import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RecurringService } from '../../application/recurring.service';
import { RecurringTargetDto } from '../../application/dto/recurring.dto';
import { OrganizationId } from '../../../../common/decorators/organization.decorator';
import { Roles } from '../../../../common/decorators/roles.decorator';

@Controller('recurring')
export class RecurringController {
  constructor(private readonly recurring: RecurringService) {}

  /** Suggested fixed income/expenses detected from history (not yet registered as bills). */
  @Get()
  list(
    @OrganizationId() orgId: string,
    @Query('type') type?: string,
    @Query('includeDismissed') includeDismissed?: string,
  ) {
    return this.recurring.list(orgId, {
      type: type === 'entrada' || type === 'saida' ? type : undefined,
      includeDismissed: includeDismissed === 'true',
    });
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Post('confirm')
  confirm(@OrganizationId() orgId: string, @Body() dto: RecurringTargetDto) {
    return this.recurring.confirm(orgId, dto);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Post('dismiss')
  dismiss(@OrganizationId() orgId: string, @Body() dto: RecurringTargetDto) {
    return this.recurring.dismiss(orgId, dto);
  }

  @Roles(UserRole.owner, UserRole.gestor)
  @Delete(':id')
  restore(
    @OrganizationId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.recurring.restore(orgId, id);
  }
}
