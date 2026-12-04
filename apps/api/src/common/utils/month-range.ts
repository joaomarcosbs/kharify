/**
 * Month helpers for columns stored as calendar dates (@db.Date).
 *
 * "Current month" is decided in APP_TIMEZONE (default America/Sao_Paulo), not in the
 * server's timezone, and ranges are half-open [start, end) at UTC midnight, which is
 * how Prisma sends/compares @db.Date values.
 */
export function appTimezone(): string {
  return process.env.APP_TIMEZONE || 'America/Sao_Paulo';
}

/** Calendar year and 0-based month of `now` as seen in the given timezone. */
export function currentYearMonth(
  now: Date = new Date(),
  tz: string = appTimezone(),
) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')!.value);
  const month = Number(parts.find((p) => p.type === 'month')!.value) - 1;
  return { year, month };
}

export interface MonthRange {
  start: Date; // inclusive
  end: Date; // exclusive
  label: string;
}

/** Latest allowed cycle start day: every month has it, so cycles never skip a month. */
export const MAX_CYCLE_START_DAY = 28;

export function clampCycleStartDay(day: unknown): number {
  const n = Math.trunc(Number(day));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_CYCLE_START_DAY);
}

/**
 * Budget month `monthsAgo` months before the current one (0 = current). With
 * `startDay` 1 it is the calendar month. With another day (say 5) the month runs from
 * the 5th to the 4th of the next one, and is named after the month it starts in; today
 * belongs to the cycle that started on the latest 5th that already happened.
 */
export function monthRange(
  monthsAgo = 0,
  now: Date = new Date(),
  tz: string = appTimezone(),
  startDay = 1,
): MonthRange {
  const day = clampCycleStartDay(startDay);
  const { year, month } = currentYearMonth(now, tz);
  const todayDay = todayUtcDate(now, tz).getUTCDate();
  // Before the start day we are still in the cycle that began last month.
  const base = todayDay >= day ? month : month - 1;
  const start = new Date(Date.UTC(year, base - monthsAgo, day));
  const end = new Date(Date.UTC(year, base - monthsAgo + 1, day));
  const label = start.toLocaleString('pt-BR', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
  return { start, end, label };
}

/** "YYYY-MM" key of the budget month a calendar date (UTC midnight) belongs to. */
export function cycleMonthKeyOf(date: Date, startDay = 1): string {
  const day = clampCycleStartDay(startDay);
  const shift = date.getUTCDate() >= day ? 0 : -1;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + shift, 1),
  )
    .toISOString()
    .slice(0, 7);
}

/** "YYYY-MM" key of the budget month `monthsAgo` before the current one. */
export function monthKey(
  monthsAgo = 0,
  now: Date = new Date(),
  tz: string = appTimezone(),
  startDay = 1,
): string {
  return monthRange(monthsAgo, now, tz, startDay)
    .start.toISOString()
    .slice(0, 7);
}

/** Today's calendar date in the given timezone, as a UTC-midnight Date (matches @db.Date). */
export function todayUtcDate(
  now: Date = new Date(),
  tz: string = appTimezone(),
): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)!.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
}
