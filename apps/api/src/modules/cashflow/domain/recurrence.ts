/**
 * Detects recurring payments/receipts (subscriptions, salary, rent...) from posted
 * transactions. Pure, so it is unit-tested (test/modules/cashflow/domain/recurrence.spec.ts).
 *
 * A group of transactions (same normalized description + direction) is recurring when:
 *  - it shows up in at least 3 months covering 60%+ of the span between the first and
 *    last occurrence (holes in bank history are tolerated), or in 2
 *    consecutive months with an identical amount and a subscription-like description;
 *  - it happens about once a month (not a daily coffee shop);
 *  - it lands around the same day of the month (80%+ of the time);
 *  - the amount is stable: identical ("fixed") or within ±30% of the median ("variable").
 * Installment purchases (finite) and investment/fee noise are ignored.
 */
import { normalizeText } from './categorization';

export type RecurrenceKind = 'fixed' | 'variable';

export interface RecurrenceTx {
  id: string;
  description?: string | null;
  type: 'entrada' | 'saida' | 'transferencia';
  amount: number;
  /** Calendar date at UTC midnight (matches @db.Date). */
  date: Date;
  categoryId?: string | null;
  installmentTotal?: number | null;
}

export interface RecurringCandidate {
  key: string;
  type: 'entrada' | 'saida';
  /** Most recent raw description, for display. */
  description: string;
  kind: RecurrenceKind;
  averageAmount: number;
  lastAmount: number;
  /** Median day of the month the payment lands on (1-31). */
  dayOfMonth: number;
  occurrences: number;
  firstDate: Date;
  lastDate: Date;
  /** Expected date of the next occurrence. */
  nextDate: Date;
  /** Seen within the last ~45 days; false means it probably stopped (cancelled). */
  active: boolean;
  categoryId: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_KEY_TOKENS = 5;
const VARIABLE_TOLERANCE = 0.3;
const MAX_DAY_DRIFT = 5;
const ACTIVE_WINDOW_DAYS = 45;
/** Share of months, between first and last occurrence, that must have a charge. */
const MIN_COVERAGE = 0.6;
/** Share of occurrences that must fall within MAX_DAY_DRIFT of the usual day. */
const MIN_ON_DAY_SHARE = 0.8;

/** Investments, fees and debt movements: money moves, but it is not a recurring bill. */
const NOISE =
  /aplica[cç][aã]o|resgate|\brdb\b|\bcdb\b|encerramento de d[ií]vida|saldo em atraso|multa|juros|\biof\b|estorno/i;
/** Wording that makes a 2-month history credible on its own. */
const SUBSCRIPTION_HINT =
  /assinatura|mensalidade|\bplano\b|sal[aá]rio|aluguel|condom[ií]nio|\bclube\b/i;

/** Stable identity of a merchant: accents/punctuation/digits dropped, first words kept. */
export function recurrenceKey(description: string | null | undefined): string {
  return normalizeText(description)
    .split(' ')
    .filter((t) => t.length > 1 && !/\d/.test(t))
    .slice(0, MAX_KEY_TOKENS)
    .join(' ');
}

const monthIndex = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Distance between two days of the month, treating the month as a 30-day circle. */
function dayDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 30 - diff);
}

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

function nextOccurrence(last: Date, dayOfMonth: number): Date {
  const year = last.getUTCFullYear();
  const month = last.getUTCMonth() + 1;
  const target = new Date(Date.UTC(year, month, 1));
  const day = Math.min(
    dayOfMonth,
    daysInMonth(target.getUTCFullYear(), target.getUTCMonth()),
  );
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), day));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function detectRecurring(
  transactions: RecurrenceTx[],
  today: Date,
): RecurringCandidate[] {
  const groups = new Map<string, RecurrenceTx[]>();
  for (const tx of transactions) {
    if (tx.type === 'transferencia') continue;
    if ((tx.installmentTotal ?? 0) > 1) continue;
    if (tx.amount <= 0 || NOISE.test(tx.description ?? '')) continue;
    const key = recurrenceKey(tx.description);
    if (!key) continue;
    const id = `${tx.type}|${key}`;
    const list = groups.get(id);
    if (list) list.push(tx);
    else groups.set(id, [tx]);
  }

  const result: RecurringCandidate[] = [];
  for (const [id, txs] of groups) {
    const candidate = analyseGroup(id, txs, today);
    if (candidate) result.push(candidate);
  }

  return result.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || b.averageAmount - a.averageAmount,
  );
}

function analyseGroup(
  id: string,
  all: RecurrenceTx[],
  today: Date,
): RecurringCandidate | null {
  const sorted = [...all].sort((a, b) => a.date.getTime() - b.date.getTime());

  // Bank histories have holes (missing exports, other card): what matters is that most
  // months between the first and last occurrence have one.
  const months = [...new Set(sorted.map((t) => monthIndex(t.date)))];
  const spanMonths = months[months.length - 1] - months[0] + 1;
  const coverage = months.length / spanMonths;
  const runMonths = months;
  const txs = sorted;

  // About one per month: rules out frequent small purchases.
  if (txs.length / runMonths.length > 1.5) return null;

  const amounts = txs.map((t) => t.amount);
  const mid = median(amounts);
  const spread = Math.max(...amounts) - Math.min(...amounts);
  const kind: RecurrenceKind =
    spread <= Math.max(0.5, mid * 0.01) ? 'fixed' : 'variable';
  if (
    kind === 'variable' &&
    amounts.some((a) => Math.abs(a - mid) > mid * VARIABLE_TOLERANCE)
  ) {
    return null;
  }

  const last = txs[txs.length - 1];
  const description = last.description ?? '';
  const enoughHistory =
    (runMonths.length >= 3 && coverage >= MIN_COVERAGE) ||
    (runMonths.length === 2 &&
      kind === 'fixed' &&
      runMonths[1] - runMonths[0] === 1 &&
      SUBSCRIPTION_HINT.test(description));
  if (!enoughHistory) return null;

  const days = txs.map((t) => t.date.getUTCDate());
  const dayOfMonth = Math.round(median(days));
  // A late payment now and then is normal: 80% of the occurrences must land near the day.
  const nearDay = days.filter(
    (d) => dayDistance(d, dayOfMonth) <= MAX_DAY_DRIFT,
  ).length;
  if (nearDay < Math.ceil(days.length * MIN_ON_DAY_SHARE)) return null;

  const categoryCounts = new Map<string, number>();
  for (const t of txs) {
    if (t.categoryId) {
      categoryCounts.set(
        t.categoryId,
        (categoryCounts.get(t.categoryId) ?? 0) + 1,
      );
    }
  }
  const categoryId =
    [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const [type, ...keyParts] = id.split('|');
  return {
    key: keyParts.join('|'),
    type: type as 'entrada' | 'saida',
    description,
    kind,
    averageAmount: round2(amounts.reduce((s, a) => s + a, 0) / amounts.length),
    lastAmount: round2(last.amount),
    dayOfMonth,
    occurrences: txs.length,
    firstDate: txs[0].date,
    lastDate: last.date,
    nextDate: nextOccurrence(last.date, dayOfMonth),
    active:
      (today.getTime() - last.date.getTime()) / DAY_MS <= ACTIVE_WINDOW_DAYS,
    categoryId,
  };
}

export interface BillLike {
  type: 'pagar' | 'receber';
  amount: number;
  description?: string | null;
  recurrence: 'nenhuma' | 'mensal' | 'anual';
}

/** Words too generic to say two descriptions are the same thing. */
const GENERIC_TOKENS = new Set([
  'transferencia',
  'recebida',
  'enviada',
  'pelo',
  'pix',
  'pagamento',
  'compra',
  'debito',
  'credito',
]);
const BILL_AMOUNT_TOLERANCE = 0.15;

const significantTokens = (text: string) =>
  normalizeText(text)
    .split(' ')
    .filter((t) => t.length >= 3 && !GENERIC_TOKENS.has(t));

/**
 * Is this detected series already registered as a recurring bill? Same direction, the
 * bill repeats, the amount is within 15%, and the descriptions share a meaningful word.
 */
export function matchesBill(
  candidate: { key: string; type: 'entrada' | 'saida'; amount: number },
  bill: BillLike,
): boolean {
  if (bill.recurrence === 'nenhuma') return false;
  const direction = candidate.type === 'saida' ? 'pagar' : 'receber';
  if (bill.type !== direction) return false;
  if (
    candidate.amount > 0 &&
    Math.abs(bill.amount - candidate.amount) >
      candidate.amount * BILL_AMOUNT_TOLERANCE
  ) {
    return false;
  }
  const billTokens = new Set(significantTokens(bill.description ?? ''));
  return significantTokens(candidate.key).some((t) => billTokens.has(t));
}

/** First expected occurrence on or after `today`, advancing month by month if it lapsed. */
export function nextDueOnOrAfter(
  expected: Date,
  dayOfMonth: number,
  today: Date,
): Date {
  let date = expected;
  let guard = 0;
  while (date.getTime() < today.getTime() && guard++ < 36) {
    date = nextOccurrence(date, dayOfMonth);
  }
  return date;
}
