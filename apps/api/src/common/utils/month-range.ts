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

/** Month range `monthsAgo` months before the current month (0 = current month). */
export function monthRange(
  monthsAgo = 0,
  now: Date = new Date(),
  tz: string = appTimezone(),
): MonthRange {
  const { year, month } = currentYearMonth(now, tz);
  const start = new Date(Date.UTC(year, month - monthsAgo, 1));
  const end = new Date(Date.UTC(year, month - monthsAgo + 1, 1));
  const label = start.toLocaleString('pt-BR', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
  return { start, end, label };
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
