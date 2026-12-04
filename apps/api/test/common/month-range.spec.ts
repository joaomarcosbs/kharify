import {
  currentYearMonth,
  clampCycleStartDay,
  cycleMonthKeyOf,
  monthKey,
  monthRange,
} from '../../src/common/utils/month-range';

describe('month-range', () => {
  const TZ = 'America/Sao_Paulo';

  it('decide o mês atual no fuso configurado, não em UTC', () => {
    // 01/12 01:00 UTC ainda é 30/11 22:00 em São Paulo
    const now = new Date('2026-12-01T01:00:00Z');
    expect(currentYearMonth(now, TZ)).toEqual({ year: 2026, month: 10 }); // novembro
    expect(currentYearMonth(now, 'UTC')).toEqual({ year: 2026, month: 11 }); // dezembro
  });

  it('gera intervalo semiaberto [início, próximo mês) à meia-noite UTC', () => {
    const { start, end } = monthRange(0, new Date('2026-11-15T12:00:00Z'), TZ);
    expect(start.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('volta meses corretamente atravessando o ano', () => {
    const { start, end } = monthRange(2, new Date('2026-01-10T12:00:00Z'), TZ);
    expect(start.toISOString()).toBe('2025-11-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2025-12-01T00:00:00.000Z');
  });

  describe('com dia de início do ciclo', () => {
    it('depois do dia de início, o ciclo atual começou neste mês', () => {
      const { start, end } = monthRange(
        0,
        new Date('2026-11-20T12:00:00Z'),
        TZ,
        5,
      );
      expect(start.toISOString()).toBe('2026-11-05T00:00:00.000Z');
      expect(end.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    });

    it('antes do dia de início, ainda vale o ciclo que começou no mês anterior', () => {
      const { start, end } = monthRange(
        0,
        new Date('2026-11-03T12:00:00Z'),
        TZ,
        5,
      );
      expect(start.toISOString()).toBe('2026-10-05T00:00:00.000Z');
      expect(end.toISOString()).toBe('2026-11-05T00:00:00.000Z');
    });

    it('no próprio dia de início o ciclo novo já começou', () => {
      expect(monthKey(0, new Date('2026-11-05T12:00:00Z'), TZ, 5)).toBe(
        '2026-11',
      );
    });

    it('volta ciclos atravessando o ano', () => {
      const { start, end } = monthRange(
        2,
        new Date('2026-01-03T12:00:00Z'),
        TZ,
        5,
      );
      expect(start.toISOString()).toBe('2025-10-05T00:00:00.000Z');
      expect(end.toISOString()).toBe('2025-11-05T00:00:00.000Z');
    });

    it('usa o fuso configurado para decidir em que ciclo estamos', () => {
      // 05/12 01:00 UTC ainda é 04/12 em São Paulo: ciclo de 5 ainda é o de novembro
      expect(monthKey(0, new Date('2026-12-05T01:00:00Z'), TZ, 5)).toBe(
        '2026-11',
      );
    });

    it('classifica uma data no ciclo a que pertence', () => {
      const d = (v: string) => new Date(`${v}T00:00:00Z`);
      expect(cycleMonthKeyOf(d('2026-11-04'), 5)).toBe('2026-10');
      expect(cycleMonthKeyOf(d('2026-11-05'), 5)).toBe('2026-11');
      expect(cycleMonthKeyOf(d('2027-01-02'), 5)).toBe('2026-12');
      expect(cycleMonthKeyOf(d('2026-11-30'))).toBe('2026-11');
    });

    it('limita o dia de início a 1-28', () => {
      expect(clampCycleStartDay(31)).toBe(28);
      expect(clampCycleStartDay(0)).toBe(1);
      expect(clampCycleStartDay('abc')).toBe(1);
      expect(clampCycleStartDay(15)).toBe(15);
    });
  });
});
