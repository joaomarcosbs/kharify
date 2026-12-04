/**
 * Day-by-day balance forecast. Pure, so it is unit-tested
 * (test/modules/cashflow/domain/forecast.spec.ts).
 *
 * The forecast covers cash accounts only (checking + wallets). Money leaves them when
 * a bill falls due or when a card invoice is paid, never when a card purchase happens.
 * Events come from three places:
 *  - bills not yet paid, repeated forward when they recur;
 *  - card invoices (posted + pending rows grouped by invoice month) due from today on,
 *    plus the installments the bank has not listed yet (installment 3/10 means 7 to go);
 *  - recurring payments detected from history that are not registered as bills.
 */
import { normalizeText } from './categorization';

export type ForecastSource = 'bill' | 'invoice' | 'detected';

export interface ForecastEvent {
  /** YYYY-MM-DD */
  date: string;
  /** Signed: positive adds to the balance, negative takes from it. */
  amount: number;
  description: string;
  source: ForecastSource;
}

export interface ForecastBill {
  type: 'pagar' | 'receber';
  amount: number;
  /** Calendar date at UTC midnight. */
  dueDate: Date;
  status: 'aberta' | 'parcial' | 'paga' | 'atrasada';
  recurrence: 'nenhuma' | 'mensal' | 'anual';
  description?: string | null;
}

export interface ForecastCardRow {
  accountId: string;
  accountName: string;
  /** Day of the month the card invoice is due (from the account's bill due date). */
  dueDay: number | null;
  type: 'entrada' | 'saida';
  amount: number;
  description?: string | null;
  /** Invoice month, YYYY-MM. */
  invoiceMonth: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;
  isCardPayment: boolean;
}

/** Used when the card has no known due date. */
export const DEFAULT_CARD_DUE_DAY = 10;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** Same day of the month `months` later, clamped to the month's length (31 -> 28/30). */
function addMonths(base: Date, months: number, day: number): Date {
  const first = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1),
  );
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  return new Date(Date.UTC(y, m, Math.min(day, daysInMonth(y, m))));
}

export function shiftMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const isCardInvoiceBill = (b: ForecastBill) =>
  b.type === 'pagar' && /fatura/i.test(b.description ?? '');

export function billEvents(
  bills: ForecastBill[],
  today: Date,
  end: Date,
  options: { skipCardInvoiceBills?: boolean } = {},
): ForecastEvent[] {
  const events: ForecastEvent[] = [];
  const sign = (b: ForecastBill) => (b.type === 'receber' ? 1 : -1);

  for (const bill of bills) {
    if (options.skipCardInvoiceBills && isCardInvoiceBill(bill)) continue;
    const description = bill.description || 'Conta';
    const push = (date: Date) =>
      events.push({
        date: iso(date),
        amount: round2(sign(bill) * bill.amount),
        description,
        source: 'bill',
      });

    const paid = bill.status === 'paga';
    if (bill.recurrence === 'nenhuma') {
      // Overdue and still unpaid: assume it gets settled today.
      if (!paid && bill.dueDate.getTime() <= end.getTime()) {
        push(bill.dueDate.getTime() < today.getTime() ? today : bill.dueDate);
      }
      continue;
    }

    const step = bill.recurrence === 'anual' ? 12 : 1;
    if (!paid && bill.dueDate.getTime() < today.getTime()) push(today);
    // A paid occurrence is done: the series continues from the next one.
    const day = bill.dueDate.getUTCDate();
    const from = paid ? addMonths(bill.dueDate, step, day) : bill.dueDate;
    for (const date of repeatDatesFrom(from, step, day, today, end)) {
      push(date);
    }
  }
  return events;
}

function repeatDatesFrom(
  first: Date,
  step: number,
  day: number,
  today: Date,
  end: Date,
): Date[] {
  const dates: Date[] = [];
  for (let i = 0; i < 600; i++) {
    const date = addMonths(first, i * step, day);
    if (date.getTime() > end.getTime()) break;
    if (date.getTime() >= today.getTime()) dates.push(date);
  }
  return dates;
}

/** Stable identity of an installment purchase on a card. */
function installmentSeriesKey(row: ForecastCardRow): string {
  const text = normalizeText(row.description)
    .replace(/\bparcela\b|\bparc\b/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [row.accountId, text, row.installmentTotal, round2(row.amount)].join(
    '|',
  );
}

/**
 * Installments the bank has not listed yet: for each purchase, the highest installment
 * seen tells how many are left; they land one invoice after the other.
 */
export function missingInstallments(
  rows: ForecastCardRow[],
): ForecastCardRow[] {
  const series = new Map<string, ForecastCardRow>();
  for (const row of rows) {
    if (row.type !== 'saida' || row.isCardPayment) continue;
    if (!row.invoiceMonth || !row.installmentNumber) continue;
    if ((row.installmentTotal ?? 0) <= 1) continue;
    const key = installmentSeriesKey(row);
    const current = series.get(key);
    if (!current || row.installmentNumber > (current.installmentNumber ?? 0)) {
      series.set(key, row);
    }
  }

  const extra: ForecastCardRow[] = [];
  for (const last of series.values()) {
    const total = last.installmentTotal ?? 0;
    const number = last.installmentNumber ?? 0;
    for (let n = number + 1; n <= total; n++) {
      extra.push({
        ...last,
        installmentNumber: n,
        invoiceMonth: shiftMonth(last.invoiceMonth as string, n - number),
      });
    }
  }
  return extra;
}

/**
 * One payment per card invoice: net spending of the invoice month (refunds subtract),
 * due on the card's due day. Invoices already past their due date are assumed paid.
 */
export function invoiceEvents(
  rows: ForecastCardRow[],
  today: Date,
  end: Date,
): ForecastEvent[] {
  const all = [...rows, ...missingInstallments(rows)];
  const groups = new Map<
    string,
    { name: string; dueDay: number | null; month: string; total: number }
  >();

  for (const row of all) {
    if (row.isCardPayment || !row.invoiceMonth) continue;
    const key = `${row.accountId}|${row.invoiceMonth}`;
    const group = groups.get(key) ?? {
      name: row.accountName,
      dueDay: row.dueDay,
      month: row.invoiceMonth,
      total: 0,
    };
    group.total += row.type === 'saida' ? row.amount : -row.amount;
    groups.set(key, group);
  }

  const events: ForecastEvent[] = [];
  for (const group of groups.values()) {
    if (group.total <= 0) continue;
    const [y, m] = group.month.split('-').map(Number);
    const day = Math.min(
      group.dueDay ?? DEFAULT_CARD_DUE_DAY,
      daysInMonth(y, m - 1),
    );
    const due = new Date(Date.UTC(y, m - 1, day));
    if (due.getTime() < today.getTime() || due.getTime() > end.getTime()) {
      continue;
    }
    events.push({
      date: iso(due),
      amount: -round2(group.total),
      description: `Fatura ${group.name}`,
      source: 'invoice',
    });
  }
  return events;
}

export interface ForecastDay {
  date: string;
  income: number;
  expense: number;
  balance: number;
  events: ForecastEvent[];
}

export interface Forecast {
  startBalance: number;
  endBalance: number;
  lowestBalance: number;
  lowestDate: string;
  /** First day the balance goes below zero, if it does. */
  firstNegativeDate: string | null;
  days: ForecastDay[];
}

export function buildForecast(
  startBalance: number,
  today: Date,
  horizonDays: number,
  events: ForecastEvent[],
): Forecast {
  const byDate = new Map<string, ForecastEvent[]>();
  for (const event of events) {
    const list = byDate.get(event.date);
    if (list) list.push(event);
    else byDate.set(event.date, [event]);
  }

  const days: ForecastDay[] = [];
  let balance = startBalance;
  let lowestBalance = startBalance;
  let lowestDate = iso(today);
  let firstNegativeDate: string | null = null;

  for (let i = 0; i < horizonDays; i++) {
    const date = iso(new Date(today.getTime() + i * 24 * 60 * 60 * 1000));
    const dayEvents = (byDate.get(date) ?? []).sort(
      (a, b) => a.amount - b.amount,
    );
    let income = 0;
    let expense = 0;
    for (const e of dayEvents) {
      if (e.amount >= 0) income += e.amount;
      else expense += -e.amount;
    }
    balance = round2(balance + income - expense);
    if (balance < lowestBalance) {
      lowestBalance = balance;
      lowestDate = date;
    }
    if (balance < 0 && !firstNegativeDate) firstNegativeDate = date;
    days.push({
      date,
      income: round2(income),
      expense: round2(expense),
      balance,
      events: dayEvents,
    });
  }

  return {
    startBalance: round2(startBalance),
    endBalance: days.length ? days[days.length - 1].balance : startBalance,
    lowestBalance,
    lowestDate,
    firstNegativeDate,
    days,
  };
}

export interface DetectedRecurring {
  type: 'entrada' | 'saida';
  description: string;
  expectedAmount: number;
  /** Next expected occurrence, YYYY-MM-DD. */
  nextDate: string;
  dayOfMonth: number;
  /** Still happening; stopped ones are not projected. */
  active: boolean;
}

/** Monthly projection of recurring payments found in history but not yet bills. */
export function detectedEvents(
  items: DetectedRecurring[],
  today: Date,
  end: Date,
): ForecastEvent[] {
  const events: ForecastEvent[] = [];
  for (const item of items) {
    if (!item.active) continue;
    const next = new Date(`${item.nextDate}T00:00:00Z`);
    // First occurrence on or after today, keeping the usual day of the month.
    for (const date of repeatDatesFrom(next, 1, item.dayOfMonth, today, end)) {
      events.push({
        date: iso(date),
        amount: round2(
          (item.type === 'entrada' ? 1 : -1) * item.expectedAmount,
        ),
        description: item.description,
        source: 'detected',
      });
    }
  }
  return events;
}
