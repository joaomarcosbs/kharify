import {
  categoryKindFor,
  matchRule,
  normalizeText,
} from '../../../../src/modules/cashflow/domain/categorization';
import { pluggyCategoryOf } from '../../../../src/modules/cashflow/domain/pluggy-mapping';

describe('categorization', () => {
  it('normalizes accents, case and spaces', () => {
    expect(normalizeText('  PADARIA   Pão Quente ')).toBe('padaria pao quente');
    expect(normalizeText(null)).toBe('');
  });

  describe('matchRule', () => {
    const rules = [
      { pattern: 'uber', categoryId: 'transport' },
      { pattern: 'Uber Eats', categoryId: 'food' },
      {
        pattern: 'salario',
        transactionType: 'entrada' as const,
        categoryId: 'pay',
      },
    ];

    it('prefers the longest (most specific) pattern', () => {
      const rule = matchRule(rules, {
        description: 'UBER *EATS 123',
        type: 'saida',
      });
      expect(rule?.categoryId).toBe('food');
    });

    it('matches ignoring accents and case', () => {
      const rule = matchRule(rules, {
        description: 'Salário março',
        type: 'entrada',
      });
      expect(rule?.categoryId).toBe('pay');
    });

    it('respects the transaction type filter', () => {
      expect(
        matchRule(rules, { description: 'salario', type: 'saida' }),
      ).toBeNull();
    });

    it('returns null without description or with blank patterns', () => {
      expect(matchRule(rules, { description: '', type: 'saida' })).toBeNull();
      expect(
        matchRule([{ pattern: '  ', categoryId: 'x' }], {
          description: 'abc',
          type: 'saida',
        }),
      ).toBeNull();
    });
  });

  it('maps transaction type to category kind', () => {
    expect(categoryKindFor('entrada')).toBe('receita');
    expect(categoryKindFor('saida')).toBe('despesa');
    expect(categoryKindFor('transferencia')).toBeNull();
  });

  it('prefers the translated Pluggy category', () => {
    expect(
      pluggyCategoryOf({
        id: '1',
        type: 'DEBIT',
        amount: 1,
        date: '',
        category: 'Groceries',
        categoryTranslated: 'Supermercado',
      }),
    ).toBe('Supermercado');
    expect(
      pluggyCategoryOf({
        id: '1',
        type: 'DEBIT',
        amount: 1,
        date: '',
        category: 'Groceries',
      }),
    ).toBe('Groceries');
    expect(
      pluggyCategoryOf({
        id: '1',
        type: 'DEBIT',
        amount: 1,
        date: '',
        category: ' ',
      }),
    ).toBeNull();
  });
});
