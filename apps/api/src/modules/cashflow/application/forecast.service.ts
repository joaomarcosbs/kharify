import { Injectable } from '@nestjs/common';
import { Account } from '@prisma/client';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { todayUtcDate } from '../../../common/utils/month-range';
import { computeAccountBalances } from './account-balances';
import { markOverdueBills } from './overdue-bills';
import { RecurringService } from './recurring.service';
import {
  billEvents,
  buildForecast,
  detectedEvents,
  Forecast,
  ForecastCardRow,
  invoiceEvents,
} from '../domain/forecast';

export const FORECAST_DEFAULT_DAYS = 60;
export const FORECAST_MAX_DAYS = 365;

@Injectable()
export class ForecastService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recurring: RecurringService,
  ) {}

  async forecast(
    organizationId: string,
    options: { days?: number; includeDetected?: boolean } = {},
  ): Promise<Forecast> {
    const db = this.prisma.rls;
    const horizon = Math.min(
      Math.max(Math.trunc(options.days ?? FORECAST_DEFAULT_DAYS), 1),
      FORECAST_MAX_DAYS,
    );
    const today = todayUtcDate();
    const end = new Date(today.getTime() + (horizon - 1) * 24 * 60 * 60 * 1000);

    // Cash only: cards are paid through invoices, brokerage accounts are not spendable.
    const accounts: Account[] = await db.account.findMany({
      where: { organizationId },
    });
    const cashAccounts = accounts.filter(
      (a) => a.type === 'conta' || a.type === 'carteira',
    );
    const balances = await computeAccountBalances(
      db,
      organizationId,
      cashAccounts,
    );
    let startBalance = 0;
    for (const value of balances.values()) startBalance += value;

    await markOverdueBills(db, organizationId);
    const bills = await db.bill.findMany({
      where: {
        organizationId,
        OR: [{ status: { not: 'paga' } }, { recurrence: { not: 'nenhuma' } }],
      },
    });

    const cards = accounts.filter((a) => a.type === 'cartao');
    const cardById = new Map(cards.map((c) => [c.id, c] as const));
    const cardRows = await db.transaction.findMany({
      where: {
        organizationId,
        accountId: { in: cards.map((c) => c.id) },
        invoiceMonth: { not: null },
        type: { in: ['entrada', 'saida'] },
      },
      select: {
        accountId: true,
        type: true,
        amount: true,
        description: true,
        invoiceMonth: true,
        installmentNumber: true,
        installmentTotal: true,
        isCardPayment: true,
      },
    });
    const rows: ForecastCardRow[] = cardRows.map((r) => {
      const card = cardById.get(r.accountId)!;
      return {
        accountId: r.accountId,
        accountName: card.name,
        dueDay: card.billDueDate ? card.billDueDate.getUTCDate() : null,
        type: r.type as 'entrada' | 'saida',
        amount: Number(r.amount),
        description: r.description,
        invoiceMonth: r.invoiceMonth,
        installmentNumber: r.installmentNumber,
        installmentTotal: r.installmentTotal,
        isCardPayment: r.isCardPayment,
      };
    });

    const invoices = invoiceEvents(rows, today, end);
    const events = [
      // A hand-made "Fatura do cartão" bill would double count the real invoices.
      ...billEvents(
        bills.map((b) => ({ ...b, amount: Number(b.amount) })),
        today,
        end,
        { skipCardInvoiceBills: invoices.length > 0 },
      ),
      ...invoices,
    ];

    if (options.includeDetected !== false) {
      const suggestions = await this.recurring.list(organizationId);
      events.push(
        ...detectedEvents(
          suggestions
            .filter((s) => s.status === 'suggested')
            .map((s) => ({
              type: s.type,
              description: s.description,
              expectedAmount: s.expectedAmount,
              nextDate: s.nextDate,
              dayOfMonth: s.dayOfMonth,
              active: s.active,
            })),
          today,
          end,
        ),
      );
    }

    return buildForecast(startBalance, today, horizon, events);
  }
}
