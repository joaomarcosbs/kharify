import {
  currentYearMonth,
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
});
