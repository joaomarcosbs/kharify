import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from '../../application/dashboard.service';
import { ForecastService } from '../../application/forecast.service';
import { OrganizationId } from '../../../../common/decorators/organization.decorator';

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly forecastService: ForecastService,
  ) {}

  @Get('summary')
  getSummary(@OrganizationId() orgId: string) {
    return this.dashboardService.getSummary(orgId);
  }

  @Get('cashflow-monthly')
  getCashflowMonthly(@OrganizationId() orgId: string) {
    return this.dashboardService.getCashflowMonthly(orgId);
  }

  @Get('category-breakdown')
  getCategoryBreakdown(@OrganizationId() orgId: string) {
    return this.dashboardService.getCategoryBreakdown(orgId);
  }

  @Get('cost-center-breakdown')
  getCostCenterBreakdown(@OrganizationId() orgId: string) {
    return this.dashboardService.getCostCenterBreakdown(orgId);
  }

  /** Day-by-day projected cash balance (bills, card invoices, recurring payments). */
  @Get('forecast')
  getForecast(
    @OrganizationId() orgId: string,
    @Query('days') days?: string,
    @Query('includeDetected') includeDetected?: string,
  ) {
    const parsed = Number(days);
    return this.forecastService.forecast(orgId, {
      days: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
      includeDetected: includeDetected !== 'false',
    });
  }
}
