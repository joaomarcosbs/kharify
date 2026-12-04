import {
  billEvents,
  buildForecast,
  detectedEvents,
  ForecastBill,
  ForecastCardRow,
  invoiceEvents,
  missingInstallments,
  shiftMonth,
} from '../../../../src/modules/cashflow/domain/forecast';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const TODAY = d('2026-12-04');
const END = d('2027-03-04');

const bill = (extra: Partial<ForecastBill>): ForecastBill => ({
  type: 'pagar',
  amount: 100,
  dueDate: d('2026-12-10'),
  status: 'aberta',
  recurrence: 'nenhuma',
  description: 'Conta',
  ...extra,
});

const card = (extra: Partial<ForecastCardRow>): ForecastCardRow => ({
  accountId: 'c1',
  accountName: 'Nubank',
  dueDay: 15,
  type: 'saida',
  amount: 100,
  description: 'Loja',
  invoiceMonth: '2026-12',
  isCardPayment: false,
  ...extra,
});

describe('shiftMonth', () => {
  it('crosses year boundaries', () => {
    expect(shiftMonth('2026-11', 3)).toBe('2027-02');
    expect(shiftMonth('2026-02', -3)).toBe('2025-11');
  });
});

describe('billEvents', () => {
  it('projects a single open bill once, on its due date', () => {
    expect(billEvents([bill({})], TODAY, END)).toEqual([
      {
        date: '2026-12-10',
        amount: -100,
        description: 'Conta',
        source: 'bill',
      },
    ]);
  });

  it('skips paid one-off bills and bills beyond the horizon', () => {
    expect(billEvents([bill({ status: 'paga' })], TODAY, END)).toEqual([]);
    expect(
      billEvents([bill({ dueDate: d('2027-06-01') })], TODAY, END),
    ).toEqual([]);
  });

  it('places an overdue bill today', () => {
    const [event] = billEvents(
      [bill({ dueDate: d('2026-11-20'), status: 'atrasada' })],
      TODAY,
      END,
    );
    expect(event.date).toBe('2026-12-04');
  });

  it('repeats monthly bills and clamps day 31 to short months', () => {
    const dates = billEvents(
      [bill({ recurrence: 'mensal', dueDate: d('2026-12-31') })],
      TODAY,
      END,
    ).map((e) => e.date);
    expect(dates).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });

  it('continues a paid recurring bill from its next occurrence', () => {
    const dates = billEvents(
      [
        bill({
          recurrence: 'mensal',
          status: 'paga',
          dueDate: d('2026-12-02'),
        }),
      ],
      TODAY,
      END,
    ).map((e) => e.date);
    expect(dates).toEqual(['2027-01-02', '2027-02-02', '2027-03-02']);
  });

  it('repeats annual bills only when due inside the horizon', () => {
    expect(
      billEvents(
        [bill({ recurrence: 'anual', dueDate: d('2026-12-20') })],
        TODAY,
        END,
      ),
    ).toHaveLength(1);
  });

  it('adds receivables as positive amounts', () => {
    const [event] = billEvents([bill({ type: 'receber' })], TODAY, END);
    expect(event.amount).toBe(100);
  });

  it('drops hand-made card invoice bills when real invoices exist', () => {
    const bills = [bill({ description: 'Fatura do cartão' })];
    expect(billEvents(bills, TODAY, END)).toHaveLength(1);
    expect(
      billEvents(bills, TODAY, END, { skipCardInvoiceBills: true }),
    ).toHaveLength(0);
  });
});

describe('invoiceEvents', () => {
  it('sums an invoice month into one payment on the due day', () => {
    const events = invoiceEvents(
      [card({ amount: 80 }), card({ amount: 20 })],
      TODAY,
      END,
    );
    expect(events).toEqual([
      {
        date: '2026-12-15',
        amount: -100,
        description: 'Fatura Nubank',
        source: 'invoice',
      },
    ]);
  });

  it('subtracts refunds and ignores invoice payments', () => {
    const events = invoiceEvents(
      [
        card({ amount: 100 }),
        card({ type: 'entrada', amount: 30 }),
        card({ type: 'entrada', amount: 500, isCardPayment: true }),
      ],
      TODAY,
      END,
    );
    expect(events[0].amount).toBe(-70);
  });

  it('assumes invoices past their due date were paid', () => {
    expect(
      invoiceEvents([card({ invoiceMonth: '2026-11' })], TODAY, END),
    ).toEqual([]);
  });

  it('falls back to day 10 without a known due date', () => {
    const [event] = invoiceEvents([card({ dueDay: null })], TODAY, END);
    expect(event.date).toBe('2026-12-10');
  });
});

describe('missingInstallments', () => {
  it('creates the installments after the last one the bank listed', () => {
    const rows = [
      card({
        description: 'Geladeira 3/6',
        installmentNumber: 3,
        installmentTotal: 6,
        invoiceMonth: '2026-12',
        amount: 50,
      }),
    ];
    const extra = missingInstallments(rows);
    expect(extra.map((r) => [r.installmentNumber, r.invoiceMonth])).toEqual([
      [4, '2027-01'],
      [5, '2027-02'],
      [6, '2027-03'],
    ]);
  });

  it('does not duplicate installments the bank already lists', () => {
    const rows = [3, 4, 5, 6].map((n) =>
      card({
        description: `Geladeira ${n}/6`,
        installmentNumber: n,
        installmentTotal: 6,
        invoiceMonth: shiftMonth('2026-12', n - 3),
        amount: 50,
      }),
    );
    expect(missingInstallments(rows)).toEqual([]);
  });

  it('feeds the projected installments into future invoices', () => {
    const events = invoiceEvents(
      [
        card({
          description: 'Geladeira 5/6',
          installmentNumber: 5,
          installmentTotal: 6,
          invoiceMonth: '2026-12',
          amount: 50,
        }),
      ],
      TODAY,
      END,
    );
    expect(events.map((e) => [e.date, e.amount])).toEqual([
      ['2026-12-15', -50],
      ['2027-01-15', -50],
    ]);
  });
});

describe('detectedEvents', () => {
  it('projects active series monthly and skips stopped ones', () => {
    const base = {
      type: 'saida' as const,
      description: 'Netflix',
      expectedAmount: 40,
      nextDate: '2026-12-20',
      dayOfMonth: 20,
    };
    const dates = detectedEvents([{ ...base, active: true }], TODAY, END).map(
      (e) => e.date,
    );
    expect(dates).toEqual(['2026-12-20', '2027-01-20', '2027-02-20']);
    expect(detectedEvents([{ ...base, active: false }], TODAY, END)).toEqual(
      [],
    );
  });
});

describe('buildForecast', () => {
  it('accumulates the balance day by day and finds the low point', () => {
    const forecast = buildForecast(100, d('2026-12-01'), 5, [
      { date: '2026-12-02', amount: -150, description: 'a', source: 'bill' },
      { date: '2026-12-04', amount: 200, description: 'b', source: 'bill' },
    ]);
    expect(forecast.days.map((x) => x.balance)).toEqual([
      100, -50, -50, 150, 150,
    ]);
    expect(forecast.lowestBalance).toBe(-50);
    expect(forecast.lowestDate).toBe('2026-12-02');
    expect(forecast.firstNegativeDate).toBe('2026-12-02');
    expect(forecast.endBalance).toBe(150);
  });

  it('reports no negative date when the balance stays positive', () => {
    const forecast = buildForecast(100, d('2026-12-01'), 3, []);
    expect(forecast.firstNegativeDate).toBeNull();
    expect(forecast.lowestBalance).toBe(100);
  });
});
