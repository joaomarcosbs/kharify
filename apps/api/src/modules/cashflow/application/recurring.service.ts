import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { todayUtcDate } from '../../../common/utils/month-range';
import {
  detectRecurring,
  matchesBill,
  nextDueOnOrAfter,
  RecurringCandidate,
} from '../domain/recurrence';
import { RecurringTargetDto } from './dto/recurring.dto';

/** How far back detection looks. */
const HISTORY_MONTHS = 14;

export interface RecurringSuggestion {
  key: string;
  type: 'entrada' | 'saida';
  description: string;
  kind: 'fixed' | 'variable';
  /** Amount expected next time: last charge when fixed, average otherwise. */
  expectedAmount: number;
  dayOfMonth: number;
  occurrences: number;
  lastDate: string;
  nextDate: string;
  /** Seen within the last ~45 days; false means it probably stopped (cancelled). */
  active: boolean;
  /** Fixed-amount expense: what people call a subscription. */
  isSubscription: boolean;
  categoryId: string | null;
  categoryName: string | null;
  status: 'suggested' | 'dismissed';
  /** Set when dismissed: pass it to restore() to bring the suggestion back. */
  dismissalId: string | null;
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

const expectedFor = (c: RecurringCandidate) =>
  c.kind === 'fixed' ? c.lastAmount : c.averageAmount;

/**
 * Suggests fixed income/expenses (bills) from the transaction history. Confirming a
 * suggestion creates a monthly bill, so bills stay the single source of truth.
 */
@Injectable()
export class RecurringService {
  constructor(private readonly prisma: PrismaService) {}

  private async detect(organizationId: string): Promise<RecurringCandidate[]> {
    const today = todayUtcDate();
    const since = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - HISTORY_MONTHS, 1),
    );
    const rows = await this.prisma.rls.transaction.findMany({
      where: {
        organizationId,
        isPending: false,
        isCardPayment: false,
        type: { in: ['entrada', 'saida'] },
        date: { gte: since, lte: today },
      },
      select: {
        id: true,
        description: true,
        type: true,
        amount: true,
        date: true,
        categoryId: true,
        installmentTotal: true,
      },
    });
    return detectRecurring(
      rows.map((r) => ({ ...r, amount: Number(r.amount) })),
      today,
    );
  }

  /** Recurring bills the user already registered. */
  private async recurringBills(organizationId: string) {
    const bills = await this.prisma.rls.bill.findMany({
      where: { organizationId, recurrence: { not: 'nenhuma' } },
      select: { type: true, amount: true, description: true, recurrence: true },
    });
    return bills.map((b) => ({ ...b, amount: Number(b.amount) }));
  }

  private isRegistered(
    c: RecurringCandidate,
    bills: Awaited<ReturnType<RecurringService['recurringBills']>>,
  ) {
    const amount = expectedFor(c);
    return bills.some((b) =>
      matchesBill({ key: c.key, type: c.type, amount }, b),
    );
  }

  /**
   * Suggestions not yet registered as a recurring bill. Dismissed ones only appear when
   * `includeDismissed` is set. `type` restricts to income or expenses.
   */
  async list(
    organizationId: string,
    options: { type?: 'entrada' | 'saida'; includeDismissed?: boolean } = {},
  ): Promise<RecurringSuggestion[]> {
    const db = this.prisma.rls;
    const candidates = await this.detect(organizationId);
    const bills = await this.recurringBills(organizationId);
    const dismissals = await db.recurringDismissal.findMany({
      where: { organizationId },
    });
    const categories = await db.category.findMany({
      where: { organizationId },
    });
    const names = new Map<string, string>(
      categories.map((c) => [c.id, c.name]),
    );
    const dismissedByKey = new Map<string, string>();
    for (const d of dismissals) dismissedByKey.set(`${d.type}|${d.key}`, d.id);

    const items: RecurringSuggestion[] = [];
    for (const c of candidates) {
      if (options.type && c.type !== options.type) continue;
      if (this.isRegistered(c, bills)) continue;
      const dismissalId = dismissedByKey.get(`${c.type}|${c.key}`) ?? null;
      if (dismissalId && !options.includeDismissed) continue;
      items.push({
        key: c.key,
        type: c.type,
        description: c.description,
        kind: c.kind,
        expectedAmount: expectedFor(c),
        dayOfMonth: c.dayOfMonth,
        occurrences: c.occurrences,
        lastDate: isoDate(c.lastDate),
        nextDate: isoDate(c.nextDate),
        active: c.active,
        isSubscription: c.type === 'saida' && c.kind === 'fixed',
        categoryId: c.categoryId,
        categoryName: names.get(c.categoryId ?? '') ?? null,
        status: dismissalId ? 'dismissed' : 'suggested',
        dismissalId,
      });
    }

    return items.sort(
      (a, b) =>
        Number(a.status === 'dismissed') - Number(b.status === 'dismissed') ||
        Number(b.active) - Number(a.active) ||
        b.expectedAmount - a.expectedAmount,
    );
  }

  private async find(organizationId: string, target: RecurringTargetDto) {
    const candidates = await this.detect(organizationId);
    const found = candidates.find(
      (c) => c.key === target.key && c.type === target.type,
    );
    if (!found) throw new NotFoundException('Recurring payment not found');
    return found;
  }

  /**
   * Registers the suggestion as a monthly bill (fixed income/expense). The amount, day
   * and category always come from server-side detection, never from the client.
   */
  async confirm(organizationId: string, target: RecurringTargetDto) {
    const db = this.prisma.rls;
    const found = await this.find(organizationId, target);

    const bills = await this.recurringBills(organizationId);
    if (this.isRegistered(found, bills)) {
      throw new ConflictException('Esta recorrência já está cadastrada.');
    }

    const bill = await db.bill.create({
      data: {
        organizationId,
        type: found.type === 'saida' ? 'pagar' : 'receber',
        amount: expectedFor(found),
        dueDate: nextDueOnOrAfter(
          found.nextDate,
          found.dayOfMonth,
          todayUtcDate(),
        ),
        status: 'aberta',
        recurrence: 'mensal',
        description: found.description,
        categoryId: found.categoryId,
      },
    });
    await db.recurringDismissal.deleteMany({
      where: { organizationId, type: found.type, key: found.key },
    });
    return bill;
  }

  async dismiss(organizationId: string, target: RecurringTargetDto) {
    const found = await this.find(organizationId, target);
    return this.prisma.rls.recurringDismissal.upsert({
      where: {
        organizationId_type_key: {
          organizationId,
          type: found.type,
          key: found.key,
        },
      },
      create: { organizationId, type: found.type, key: found.key },
      update: {},
    });
  }

  /** Brings a dismissed suggestion back. */
  async restore(organizationId: string, id: string) {
    const row = await this.prisma.rls.recurringDismissal.findFirst({
      where: { id, organizationId },
    });
    if (!row) throw new NotFoundException('Dismissal not found');
    await this.prisma.rls.recurringDismissal.delete({ where: { id } });
  }
}
