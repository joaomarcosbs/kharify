import { DebtEntity } from '../../../../src/modules/debt/domain/debt.entity';

describe('DebtEntity - Domain Math', () => {
  describe('simulateByTargetMonths', () => {
    it('deve simular uma quitação de R$10.000 em 10 meses a 1%', () => {
      const balance = 10000;
      const rate = 0.01;
      const targetMonths = 10;

      const table = DebtEntity.simulateByTargetMonths(
        balance,
        rate,
        targetMonths,
      );

      expect(table).toHaveLength(10);
      expect(table[0].paymentAmount).toBeCloseTo(1055.82, 2); // PMT price table
      expect(table[9].remainingBalance).toBeCloseTo(0, 2);
    });

    it('deve lidar amigavelmente com taxa de 0%', () => {
      const table = DebtEntity.simulateByTargetMonths(1000, 0, 10);
      expect(table).toHaveLength(10);
      expect(table[0].paymentAmount).toBe(100);
      expect(table[0].interestPaid).toBe(0);
      expect(table[9].remainingBalance).toBe(0);
    });
  });

  describe('simulateByBonusPayment', () => {
    it('deve encurtar o prazo quando um pagamento extra é adicionado', () => {
      // Sem extra daria em aprox 10 meses a 1055.82/mês. Com extra 1000/mes vai para metade.
      const table = DebtEntity.simulateByBonusPayment(
        10000,
        0.01,
        1055.82,
        1000,
      );

      expect(table.length).toBeLessThan(10); // Quitou antes dos 10 originais
      expect(table[table.length - 1].remainingBalance).toBeCloseTo(0, 1);
    });

    it('deve lançar erro se o PMT não cobre os juros (Loop Break Limit)', () => {
      // Saldo 1000, taxa 10%. Juros 1º mes = 100.
      // Pagamento de 50 nunca abaterá principal.
      expect(() => {
        DebtEntity.simulateByBonusPayment(1000, 0.1, 50, 0);
      }).toThrow(
        'Payment amount covers less than initial interest. Debt will never be paid off.',
      );
    });
  });
});

describe('DebtEntity.balanceAfterPayments', () => {
  it('sem taxa é original menos a soma dos pagamentos', () => {
    expect(
      DebtEntity.balanceAfterPayments(1000, 0, [
        { amount: 300 },
        { amount: 200 },
      ]),
    ).toBe(500);
  });

  it('com taxa, cada pagamento cobra os juros do período antes de amortizar', () => {
    // 1000 * 1.10 - 550 = 550 ; 550 * 1.10 - 550 = 55
    expect(
      DebtEntity.balanceAfterPayments(1000, 0.1, [
        { amount: 550 },
        { amount: 550 },
      ]),
    ).toBe(55);
  });

  it('pagamento menor que os juros faz o saldo crescer', () => {
    expect(DebtEntity.balanceAfterPayments(1000, 0.1, [{ amount: 50 }])).toBe(
      1050,
    );
  });

  it('pagamento extra amortiza mais do que a parcela normal', () => {
    const normal = DebtEntity.balanceAfterPayments(1000, 0.1, [
      { amount: 200 },
    ]);
    const extra = DebtEntity.balanceAfterPayments(1000, 0.1, [{ amount: 400 }]);
    expect(normal).toBe(900);
    expect(extra).toBe(700);
  });

  it('nunca fica negativo e para de acumular juros depois de quitar', () => {
    expect(
      DebtEntity.balanceAfterPayments(100, 0.1, [
        { amount: 500 },
        { amount: 50 },
      ]),
    ).toBe(0);
  });

  it('sem pagamentos o saldo é o valor original', () => {
    expect(DebtEntity.balanceAfterPayments(1234.56, 0.05, [])).toBe(1234.56);
  });
});
