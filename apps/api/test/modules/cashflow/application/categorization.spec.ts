import { categorizeUncategorized } from '../../../../src/modules/cashflow/application/categorization';

describe('categorizeUncategorized', () => {
  const build = (txs: any[], rules: any[] = [], categories: any[] = []) => {
    const db: any = {
      categoryRule: { findMany: jest.fn().mockResolvedValue(rules) },
      category: {
        findMany: jest.fn().mockResolvedValue(categories),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: `new-${data.name}`, ...data }),
          ),
      },
      transaction: {
        findMany: jest.fn().mockResolvedValue(txs),
        updateMany: jest
          .fn()
          .mockImplementation(({ where }) =>
            Promise.resolve({ count: where.id.in.length }),
          ),
      },
    };
    return db;
  };

  it('applies rules before Pluggy categories', async () => {
    const db = build(
      [
        {
          id: 't1',
          description: 'Uber trip',
          type: 'saida',
          pluggyCategory: 'Taxi',
        },
      ],
      [{ pattern: 'uber', categoryId: 'transport' }],
    );
    expect(await categorizeUncategorized(db, 'org')).toBe(1);
    expect(db.category.create).not.toHaveBeenCalled();
    expect(db.transaction.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['t1'] }, organizationId: 'org', categoryId: null },
      data: { categoryId: 'transport' },
    });
  });

  it('reuses an existing category by name and kind, creating missing ones once', async () => {
    const db = build(
      [
        {
          id: 't1',
          description: 'a',
          type: 'saida',
          pluggyCategory: 'Supermercado',
        },
        {
          id: 't2',
          description: 'b',
          type: 'saida',
          pluggyCategory: 'supermercado',
        },
        {
          id: 't3',
          description: 'c',
          type: 'entrada',
          pluggyCategory: 'Salário',
        },
        {
          id: 't4',
          description: 'd',
          type: 'saida',
          pluggyCategory: 'Farmácia',
        },
        {
          id: 't5',
          description: 'e',
          type: 'saida',
          pluggyCategory: 'Farmácia',
        },
      ],
      [],
      [{ id: 'cat-super', name: 'Supermercado', kind: 'despesa' }],
    );
    expect(await categorizeUncategorized(db, 'org')).toBe(5);
    expect(db.category.create).toHaveBeenCalledTimes(2);
    const calls = db.transaction.updateMany.mock.calls.map((c: any) => [
      c[0].data.categoryId,
      c[0].where.id.in,
    ]);
    expect(calls).toEqual(
      expect.arrayContaining([
        ['cat-super', ['t1', 't2']],
        ['new-Salário', ['t3']],
        ['new-Farmácia', ['t4', 't5']],
      ]),
    );
  });

  it('leaves transactions without rule or Pluggy category alone', async () => {
    const db = build([
      { id: 't1', description: 'x', type: 'saida', pluggyCategory: null },
    ]);
    expect(await categorizeUncategorized(db, 'org')).toBe(0);
    expect(db.transaction.updateMany).not.toHaveBeenCalled();
  });
});
