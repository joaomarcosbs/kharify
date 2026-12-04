/** Pure limit math, unit-tested in test/modules/cashflow/domain/spending-limit.spec.ts. */

export type LimitState = 'ok' | 'warning' | 'exceeded';

/** Share of the limit at which the user is warned. */
export const WARNING_THRESHOLD = 0.8;

export interface LimitStatus {
  spent: number;
  limit: number;
  remaining: number; // negative once exceeded
  percent: number; // 0..n, 100 = limit reached
  state: LimitState;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function limitStatus(spent: number, limit: number): LimitStatus {
  const ratio = limit > 0 ? spent / limit : 0;
  const state: LimitState =
    ratio > 1 ? 'exceeded' : ratio >= WARNING_THRESHOLD ? 'warning' : 'ok';
  return {
    spent: round2(spent),
    limit: round2(limit),
    remaining: round2(limit - spent),
    percent: Math.round(ratio * 1000) / 10,
    state,
  };
}

/**
 * Parses "YYYY-MM" into a half-open UTC range matching @db.Date columns; null if
 * invalid. The month starts on `startDay` (the organization's cycle start day).
 */
export function parseMonth(
  value: string | undefined,
  startDay = 1,
): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  return {
    start: new Date(Date.UTC(year, month, startDay)),
    end: new Date(Date.UTC(year, month + 1, startDay)),
  };
}
