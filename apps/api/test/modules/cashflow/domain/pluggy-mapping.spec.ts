import {
  bankAccountName,
  cardAccountFields,
  cardAccountName,
  cardTransactionFields,
  detectCardPaymentIds,
  resolveAccountName,
} from '../../../../src/modules/cashflow/domain/pluggy-mapping';

const card = {
  id: 'card-1',
  type: 'CREDIT',
  subtype: 'CREDIT_CARD',
  name: 'ultraviolet-black',
  number: '1234',
  creditData: {
    brand: 'MASTERCARD',
    level: 'BLACK',
    creditLimit: 5000,
    availableCreditLimit: 3200.5,
    balanceDueDate: '2026-11-12T00:00:00.000Z',
    minimumPayment: 150,
  },
};

describe('nomes de conta', () => {
  it('cartão: bandeira + nível + final', () => {
    expect(cardAccountName(card)).toBe('Mastercard Black ••••1234');
  });

  it('cartão sem bandeira cai para o nome da Pluggy', () => {
    expect(cardAccountName({ ...card, creditData: null })).toBe(
      'ultraviolet-black',
    );
  });

  it('conta bancária prefere o nome comercial', () => {
    expect(
      bankAccountName(
        { id: 'a', name: 'Nu Pagamentos S.A.', marketingName: 'Conta Nu' },
        'Banco',
      ),
    ).toBe('Conta Nu');
    expect(
      bankAccountName(
        { id: 'a', name: 'Nu Pagamentos S.A.', marketingName: null },
        'Banco',
      ),
    ).toBe('Nu Pagamentos S.A.');
    expect(bankAccountName({ id: 'a', number: '99' }, 'Banco')).toBe(
      'Banco 99',
    );
  });

  it('só renomeia se o usuário não tiver editado o nome', () => {
    // nome atual = nome antigo gerado pela Pluggy -> pode trocar pelo novo
    expect(
      resolveAccountName(
        'ultraviolet-black',
        card,
        'Mastercard Black ••••1234',
      ),
    ).toBe('Mastercard Black ••••1234');
    // usuário renomeou -> preserva
    expect(
      resolveAccountName('Meu cartão', card, 'Mastercard Black ••••1234'),
    ).toBe('Meu cartão');
    // sem nome atual -> usa o novo
    expect(resolveAccountName(null, card, 'X')).toBe('X');
  });
});

describe('dados do cartão', () => {
  it('extrai limite, vencimento e identificação', () => {
    const f = cardAccountFields(card);
    expect(f.creditLimit).toBe(5000);
    expect(f.availableCreditLimit).toBe(3200.5);
    expect(f.minimumPayment).toBe(150);
    expect(f.cardBrand).toBe('MASTERCARD');
    expect(f.cardLevel).toBe('BLACK');
    expect(f.cardLast4).toBe('1234');
    expect(f.billDueDate?.toISOString().slice(0, 10)).toBe('2026-11-12');
  });

  it('conta sem creditData devolve tudo nulo', () => {
    expect(
      cardAccountFields({ id: 'x', type: 'BANK', creditData: null }),
    ).toEqual({
      creditLimit: null,
      availableCreditLimit: null,
      billDueDate: null,
      minimumPayment: null,
      cardBrand: null,
      cardLevel: null,
      cardLast4: null,
    });
  });
});

describe('campos de fatura da transação', () => {
  it('usa billForecastDate (AAAA-MM) como mês da fatura e lê as parcelas', () => {
    expect(
      cardTransactionFields({
        id: 't',
        type: 'DEBIT',
        amount: 10,
        date: '2026-11-01',
        creditCardMetadata: {
          billForecastDate: '2026-12',
          installmentNumber: 3,
          totalInstallments: 12,
        },
      }),
    ).toEqual({
      invoiceMonth: '2026-12',
      installmentNumber: 3,
      installmentTotal: 12,
    });
  });

  it('aceita data completa e ignora valores inválidos', () => {
    expect(
      cardTransactionFields({
        id: 't',
        type: 'DEBIT',
        amount: 1,
        date: 'x',
        creditCardMetadata: { billForecastDate: '2027-01-05' },
      }).invoiceMonth,
    ).toBe('2027-01');
    expect(
      cardTransactionFields({
        id: 't',
        type: 'DEBIT',
        amount: 1,
        date: 'x',
        creditCardMetadata: { billForecastDate: 'abc' },
      }).invoiceMonth,
    ).toBeNull();
    expect(
      cardTransactionFields({ id: 't', type: 'DEBIT', amount: 1, date: 'x' }),
    ).toEqual({
      invoiceMonth: null,
      installmentNumber: null,
      installmentTotal: null,
    });
  });
});

describe('detectCardPaymentIds', () => {
  const bank = { id: 'bank', type: 'BANK', subtype: 'CHECKING_ACCOUNT' };

  it('marca o pagamento no cartão e o débito correspondente na conta (mesmo valor, até 3 dias)', () => {
    const ids = detectCardPaymentIds([
      {
        account: card,
        transactions: [
          {
            id: 'c-pay',
            type: 'CREDIT',
            amount: -500,
            date: '2026-11-10',
            operationType: 'PAGAMENTO_FATURA',
          },
          {
            id: 'c-buy',
            type: 'DEBIT',
            amount: 80,
            date: '2026-11-02',
            operationType: 'PAGAMENTO',
          },
        ],
      },
      {
        account: bank,
        transactions: [
          {
            id: 'b-pay',
            type: 'DEBIT',
            amount: -500,
            date: '2026-11-09',
            description: 'Pagamento recebido',
          },
          {
            id: 'b-pix',
            type: 'DEBIT',
            amount: -80,
            date: '2026-11-02',
            description: 'Pix mercado',
          },
        ],
      },
    ]);
    expect([...ids].sort()).toEqual(['b-pay', 'c-pay']);
  });

  it('não casa valores diferentes nem datas distantes', () => {
    const ids = detectCardPaymentIds([
      {
        account: card,
        transactions: [
          {
            id: 'c-pay',
            type: 'CREDIT',
            amount: -500,
            date: '2026-11-10',
            operationType: 'PAGAMENTO_FATURA',
          },
        ],
      },
      {
        account: bank,
        transactions: [
          { id: 'b1', type: 'DEBIT', amount: -499, date: '2026-11-10' },
          { id: 'b2', type: 'DEBIT', amount: -500, date: '2026-11-20' },
        ],
      },
    ]);
    expect([...ids]).toEqual(['c-pay']);
  });

  it('cada débito da conta só pode casar com um pagamento', () => {
    const ids = detectCardPaymentIds([
      {
        account: card,
        transactions: [
          {
            id: 'c1',
            type: 'CREDIT',
            amount: -100,
            date: '2026-11-10',
            operationType: 'PAGAMENTO_FATURA',
          },
          {
            id: 'c2',
            type: 'CREDIT',
            amount: -100,
            date: '2026-11-10',
            operationType: 'PAGAMENTO_FATURA',
          },
        ],
      },
      {
        account: bank,
        transactions: [
          { id: 'b1', type: 'DEBIT', amount: -100, date: '2026-11-10' },
        ],
      },
    ]);
    expect([...ids].sort()).toEqual(['b1', 'c1', 'c2']);
  });

  it('reconhece "pagamento de fatura" na descrição da conta mesmo sem par no cartão', () => {
    const ids = detectCardPaymentIds([
      {
        account: bank,
        transactions: [
          {
            id: 'b1',
            type: 'DEBIT',
            amount: -42,
            date: '2026-11-10',
            description: 'Pagamento de fatura',
          },
          {
            id: 'b2',
            type: 'DEBIT',
            amount: -90,
            date: '2026-11-10',
            description: 'Fatura Vivo',
          },
        ],
      },
    ]);
    expect([...ids]).toEqual(['b1']);
  });

  it('sem cartão não marca nada', () => {
    expect(
      detectCardPaymentIds([
        {
          account: bank,
          transactions: [
            { id: 'b', type: 'DEBIT', amount: -5, date: '2026-11-10' },
          ],
        },
      ]).size,
    ).toBe(0);
  });
});
