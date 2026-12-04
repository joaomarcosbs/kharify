/**
 * Pure categorization rules. No I/O, so they are unit-tested
 * (see test/modules/cashflow/domain/categorization.spec.ts).
 */

export type TxKind = 'entrada' | 'saida' | 'transferencia';

export interface RuleLike {
  pattern: string;
  transactionType?: TxKind | null;
  categoryId: string;
  costCenterId?: string | null;
}

export interface CategorizableTransaction {
  description?: string | null;
  type: TxKind;
  pluggyCategory?: string | null;
}

/** Lowercase, no accents, punctuation as space: "PADARIA *Pão Quente" -> "padaria pao quente". */
export function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * First rule whose pattern is contained in the description wins. Longer patterns are
 * tried first so "uber eats" beats "uber"; ties keep the given order.
 */
export function matchRule<R extends RuleLike>(
  rules: R[],
  tx: CategorizableTransaction,
): R | null {
  const text = normalizeText(tx.description);
  if (!text) return null;
  const ordered = rules
    .map((rule) => ({ rule, pattern: normalizeText(rule.pattern) }))
    .filter(({ pattern }) => pattern.length > 0)
    .sort((a, b) => b.pattern.length - a.pattern.length);
  for (const { rule, pattern } of ordered) {
    if (rule.transactionType && rule.transactionType !== tx.type) continue;
    if (text.includes(pattern)) return rule;
  }
  return null;
}

/** Category kind a transaction belongs to; transfers are not categorized. */
export function categoryKindFor(type: TxKind): 'receita' | 'despesa' | null {
  if (type === 'entrada') return 'receita';
  if (type === 'saida') return 'despesa';
  return null;
}

/** Pluggy category label, trimmed; null when blank. */
export function cleanPluggyCategory(
  value: string | null | undefined,
): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, 80) : null;
}
