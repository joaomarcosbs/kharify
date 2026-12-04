import { Module } from '@nestjs/common';
import { AccountsService } from './application/accounts.service';
import { BillsService } from './application/bills.service';
import { CategoriesService } from './application/categories.service';
import { CategoryRulesService } from './application/category-rules.service';
import { SpendingLimitsService } from './application/spending-limits.service';
import { RecurringService } from './application/recurring.service';
import { CostCentersService } from './application/cost-centers.service';
import { TransactionsService } from './application/transactions.service';
import { ForecastService } from './application/forecast.service';
import { DashboardService } from './application/dashboard.service';
import { PluggyService } from './application/pluggy.service';
import { AccountsController } from './infrastructure/controllers/accounts.controller';
import { BillsController } from './infrastructure/controllers/bills.controller';
import { CategoriesController } from './infrastructure/controllers/categories.controller';
import { CategoryRulesController } from './infrastructure/controllers/category-rules.controller';
import { SpendingLimitsController } from './infrastructure/controllers/spending-limits.controller';
import { RecurringController } from './infrastructure/controllers/recurring.controller';
import { CostCentersController } from './infrastructure/controllers/cost-centers.controller';
import { TransactionsController } from './infrastructure/controllers/transactions.controller';
import { DashboardController } from './infrastructure/controllers/dashboard.controller';
import { PluggyController } from './infrastructure/controllers/pluggy.controller';

@Module({
  imports: [],
  controllers: [
    AccountsController,
    BillsController,
    CategoriesController,
    CategoryRulesController,
    SpendingLimitsController,
    RecurringController,
    CostCentersController,
    TransactionsController,
    DashboardController,
    PluggyController,
  ],
  providers: [
    AccountsService,
    BillsService,
    CategoriesService,
    CategoryRulesService,
    SpendingLimitsService,
    RecurringService,
    CostCentersService,
    TransactionsService,
    DashboardService,
    ForecastService,
    PluggyService,
  ],
  exports: [
    AccountsService,
    BillsService,
    CategoriesService,
    CategoryRulesService,
    SpendingLimitsService,
    RecurringService,
    CostCentersService,
    TransactionsService,
    DashboardService,
    PluggyService,
  ],
})
export class CashflowModule {}
