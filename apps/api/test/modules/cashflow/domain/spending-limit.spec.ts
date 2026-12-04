import {
  limitStatus,
  parseMonth,
} from '../../../../src/modules/cashflow/domain/spending-limit';

describe('spending limits', () => {
  it('is ok below 80%', () => {
    expect(limitStatus(300, 500)).toEqual({
      spent: 300,
      limit: 500,
      remaining: 200,
      percent: 60,
      state: 'ok',
    });
  });

  it('warns from 80% up to and including 100%', () => {
    expect(limitStatus(400, 500).state).toBe('warning');
    expect(limitStatus(500, 500).state).toBe('warning');
  });

  it('is exceeded above 100% with negative remaining', () => {
    const s = limitStatus(550.5, 500);
    expect(s.state).toBe('exceeded');
    expect(s.remaining).toBe(-50.5);
    expect(s.percent).toBe(110.1);
  });

  it('handles zero spending and a zero limit without dividing by zero', () => {
    expect(limitStatus(0, 500).state).toBe('ok');
    expect(limitStatus(10, 0).percent).toBe(0);
  });

  it('parses YYYY-MM into a half-open UTC range', () => {
    expect(parseMonth('2026-12')).toEqual({
      start: new Date('2026-12-01T00:00:00Z'),
      end: new Date('2027-01-01T00:00:00Z'),
    });
    expect(parseMonth('2026-12', 5)).toEqual({
      start: new Date('2026-12-05T00:00:00Z'),
      end: new Date('2027-01-05T00:00:00Z'),
    });
    expect(parseMonth('2026-13')).toBeNull();
    expect(parseMonth(undefined)).toBeNull();
    expect(parseMonth('abc')).toBeNull();
  });
});
