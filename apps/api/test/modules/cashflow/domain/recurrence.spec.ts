import {
  detectRecurring,
  matchesBill,
  nextDueOnOrAfter,
  recurrenceKey,
  RecurrenceTx,
} from '../../../../src/modules/cashflow/domain/recurrence';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
let seq = 0;
const tx = (
  description: string,
  date: string,
  amount: number,
  extra: Partial<RecurrenceTx> = {},
): RecurrenceTx => ({
  id: `t${seq++}`,
  description,
  type: 'saida',
  amount,
  date: d(date),
  ...extra,
});
const monthly = (
  description: string,
  amounts: number[],
  start = '2026-06-05',
  extra: Partial<RecurrenceTx> = {},
) =>
  amounts.map((amount, i) => {
    const base = new Date(start + 'T00:00:00Z');
    base.setUTCMonth(base.getUTCMonth() + i);
    return tx(description, base.toISOString().slice(0, 10), amount, extra);
  });

const TODAY = d('2026-11-30');

describe('recurrenceKey', () => {
  it('ignores case, accents, punctuation and digits', () => {
    expect(recurrenceKey('NETFLIX.COM')).toBe('netflix com');
    expect(recurrenceKey('PG *Full Cycle 03/12')).toBe('pg full cycle');
    expect(recurrenceKey('Transferência recebida|Luciano Rodrigues')).toBe(
      'transferencia recebida luciano rodrigues',
    );
    expect(recurrenceKey('')).toBe('');
  });
});

describe('detectRecurring', () => {
  it('detects a fixed-amount subscription', () => {
    const [c] = detectRecurring(
      monthly('NETFLIX.COM', [20.9, 20.9, 20.9, 20.9, 20.9, 20.9]),
      TODAY,
    );
    expect(c).toMatchObject({
      key: 'netflix com',
      type: 'saida',
      kind: 'fixed',
      averageAmount: 20.9,
      dayOfMonth: 5,
      occurrences: 6,
      active: true,
    });
    expect(c.nextDate).toEqual(d('2026-12-05'));
  });

  it('detects a variable bill within ±30% (e.g. electricity)', () => {
    const [c] = detectRecurring(
      monthly('CEEE ENERGIA', [180, 210, 195, 230, 205], '2026-07-10'),
      TODAY,
    );
    expect(c.kind).toBe('variable');
    expect(c.occurrences).toBe(5);
  });

  it('detects recurring income', () => {
    const [c] = detectRecurring(
      monthly('Salário mensal', [12500, 12500, 12500], '2026-09-05', {
        type: 'entrada',
      }),
      TODAY,
    );
    expect(c).toMatchObject({ type: 'entrada', kind: 'fixed' });
  });

  it('rejects wildly varying amounts', () => {
    expect(
      detectRecurring(
        monthly('ESTAC SHOPPING', [2.75, 23.25, 9, 15, 4], '2026-07-15'),
        TODAY,
      ),
    ).toEqual([]);
  });

  it('rejects frequent purchases in the same month', () => {
    const txs = [
      ...monthly('PADARIA', [10, 10, 10], '2026-09-05'),
      ...monthly('PADARIA', [10, 10, 10], '2026-09-12'),
      ...monthly('PADARIA', [10, 10, 10], '2026-09-19'),
    ];
    expect(detectRecurring(txs, TODAY)).toEqual([]);
  });

  it('rejects irregular days of the month', () => {
    const txs = [
      tx('ACADEMIA X', '2026-08-02', 100),
      tx('ACADEMIA X', '2026-09-20', 100),
      tx('ACADEMIA X', '2026-10-08', 100),
    ];
    expect(detectRecurring(txs, TODAY)).toEqual([]);
  });

  it('tolerates an occasional late payment in a long series', () => {
    const txs = monthly('MENSALIDADE XYZ', Array(10).fill(80), '2026-01-05');
    txs[4].date = d('2026-05-12');
    const [c] = detectRecurring(txs, TODAY);
    expect(c).toMatchObject({ dayOfMonth: 5, occurrences: 10 });
  });

  it('needs 3 months, except 2 consecutive identical subscription-like ones', () => {
    expect(
      detectRecurring(monthly('LOJA ABC', [50, 50], '2026-09-05'), TODAY),
    ).toEqual([]);
    expect(
      detectRecurring(
        monthly('PICPAY*ASSINATURA', [15.99, 15.99], '2026-10-07'),
        TODAY,
      ),
    ).toHaveLength(1);
  });

  it('ignores installment purchases, investments and fees', () => {
    const txs = [
      ...monthly('MAGAZINE LUIZA', [99, 99, 99, 99], '2026-07-05', {
        installmentTotal: 10,
      }),
      ...monthly('APLICAÇÃO RDB', [500, 500, 500], '2026-09-05'),
      ...monthly('Multa de atraso', [11.7, 11.7, 11.7], '2026-09-05'),
    ];
    expect(detectRecurring(txs, TODAY)).toEqual([]);
  });

  it('tolerates one skipped month', () => {
    const txs = [
      tx('SPOTIFY', '2026-06-03', 21.9),
      tx('SPOTIFY', '2026-07-03', 21.9),
      tx('SPOTIFY', '2026-09-03', 21.9),
      tx('SPOTIFY', '2026-10-03', 21.9),
    ];
    expect(detectRecurring(txs, TODAY)).toHaveLength(1);
  });

  it('tolerates holes in the bank history (9 of 13 months)', () => {
    const dates = [
      '2025-10-22',
      '2025-11-22',
      '2025-12-22',
      '2026-01-22',
      '2026-03-22',
      '2026-04-22',
      '2026-05-22',
      '2026-08-22',
      '2026-10-22',
    ];
    const [c] = detectRecurring(
      dates.map((date) => tx('Netflix.Com', date, 20.9)),
      TODAY,
    );
    expect(c).toMatchObject({ kind: 'fixed', occurrences: 9, dayOfMonth: 22 });
  });

  it('rejects sparse sightings (3 in a 12-month span)', () => {
    const txs = [
      tx('FEIRA LIVRE', '2026-01-05', 80),
      tx('FEIRA LIVRE', '2026-06-05', 80),
      tx('FEIRA LIVRE', '2026-10-05', 80),
    ];
    expect(detectRecurring(txs, TODAY)).toEqual([]);
  });

  it('marks a series as inactive when it stopped', () => {
    const [c] = detectRecurring(
      monthly('CLUBE DO LIVRO', [39.9, 39.9, 39.9, 39.9], '2026-01-10'),
      TODAY,
    );
    expect(c.active).toBe(false);
  });

  it('keeps income and expense with the same description apart', () => {
    const txs = [
      ...monthly('JOAO SILVA', [100, 100, 100], '2026-09-05'),
      ...monthly('JOAO SILVA', [100, 100, 100], '2026-09-05', {
        type: 'entrada',
      }),
    ];
    const found = detectRecurring(txs, TODAY);
    expect(found.map((c) => c.type).sort()).toEqual(['entrada', 'saida']);
  });

  it('uses the most common category and clamps next date to month length', () => {
    const txs = [
      tx('SEGURO', '2026-08-31', 80, { categoryId: 'a' }),
      tx('SEGURO', '2026-09-30', 80, { categoryId: 'b' }),
      tx('SEGURO', '2026-10-31', 80, { categoryId: 'b' }),
      tx('SEGURO', '2026-11-30', 80, { categoryId: 'b' }),
    ];
    const [c] = detectRecurring(txs, TODAY);
    expect(c.categoryId).toBe('b');
    expect(c.dayOfMonth).toBe(31);
    expect(c.nextDate).toEqual(d('2026-12-31'));
  });

  it('ignores transfers and non-positive amounts', () => {
    expect(
      detectRecurring(
        monthly('X Y', [10, 10, 10], '2026-09-05', { type: 'transferencia' }),
        TODAY,
      ),
    ).toEqual([]);
  });
});

describe('matchesBill', () => {
  const candidate = {
    key: 'netflix com',
    type: 'saida' as const,
    amount: 20.9,
  };
  const bill = {
    type: 'pagar' as const,
    amount: 20.9,
    description: 'Netflix',
    recurrence: 'mensal' as const,
  };

  it('matches a recurring bill with a shared word and similar amount', () => {
    expect(matchesBill(candidate, bill)).toBe(true);
    expect(matchesBill(candidate, { ...bill, amount: 23 })).toBe(true);
    expect(matchesBill(candidate, { ...bill, recurrence: 'anual' })).toBe(true);
  });

  it('does not match one-off bills, other directions, far amounts or other words', () => {
    expect(matchesBill(candidate, { ...bill, recurrence: 'nenhuma' })).toBe(
      false,
    );
    expect(matchesBill(candidate, { ...bill, type: 'receber' })).toBe(false);
    expect(matchesBill(candidate, { ...bill, amount: 50 })).toBe(false);
    expect(matchesBill(candidate, { ...bill, description: 'Spotify' })).toBe(
      false,
    );
    expect(matchesBill(candidate, { ...bill, description: null })).toBe(false);
  });

  it('ignores generic words like "transferência recebida"', () => {
    const income = {
      key: 'transferencia recebida luciano rodrigues',
      type: 'entrada' as const,
      amount: 16.65,
    };
    const other = {
      type: 'receber' as const,
      amount: 16.65,
      description: 'Transferência recebida',
      recurrence: 'mensal' as const,
    };
    expect(matchesBill(income, other)).toBe(false);
    expect(matchesBill(income, { ...other, description: 'Luciano' })).toBe(
      true,
    );
  });
});

describe('nextDueOnOrAfter', () => {
  it('keeps a future date and advances a lapsed one by whole months', () => {
    expect(nextDueOnOrAfter(d('2026-12-05'), 5, TODAY)).toEqual(
      d('2026-12-05'),
    );
    expect(nextDueOnOrAfter(d('2026-09-22'), 22, TODAY)).toEqual(
      d('2026-12-22'),
    );
    expect(nextDueOnOrAfter(d('2026-11-30'), 31, TODAY)).toEqual(
      d('2026-11-30'),
    );
  });
});
