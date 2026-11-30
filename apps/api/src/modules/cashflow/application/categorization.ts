import {
  categoryKindFor,
  matchRule,
  normalizeText,
} from '../domain/categorization';

/**
 * Fills `categoryId` on transactions that have none, never touching ones the user (or an
 * earlier run) already categorized:
 *   1. the organization's rules (description contains pattern);
 *   2. Pluggy's own category, mapped to an organization category with the same name and
 *      kind (created on the fly, as "necessario", when it does not exist yet).
 * Invoice payments and transfers are internal movement and stay uncategorized.
 * Returns how many transactions were categorized.
 */
export async function categorizeUncategorized(
  db: any,
  organizationId: string,
): Promise<number> {
  const [rules, categories, transactions] = await Promise.all([
    db.categoryRule.findMany({ where: { organizationId } }),
    db.category.findMany({ where: { organizationId } }),
    db.transaction.findMany({
      where: {
        organizationId,
        categoryId: null,
        isCardPayment: false,
        type: { in: ['entrada', 'saida'] },
      },
      select: { id: true, description: true, type: true, pluggyCategory: true },
    }),
  ]);
  if (transactions.length === 0) return 0;

  const byKey = new Map<string, string>(
    categories.map((c: any) => [`${c.kind}:${normalizeText(c.name)}`, c.id]),
  );
  const assignments = new Map<string, string[]>();
  const assign = (categoryId: string, txId: string) => {
    const list = assignments.get(categoryId);
    if (list) list.push(txId);
    else assignments.set(categoryId, [txId]);
  };

  for (const tx of transactions) {
    const rule = matchRule(rules, tx);
    if (rule) {
      assign(rule.categoryId, tx.id);
      continue;
    }
    const kind = categoryKindFor(tx.type);
    const name = tx.pluggyCategory?.trim();
    if (!kind || !name) continue;

    const key = `${kind}:${normalizeText(name)}`;
    let categoryId = byKey.get(key);
    if (!categoryId) {
      const created = await db.category.create({
        data: { organizationId, name, kind, groupType: 'necessario' },
      });
      categoryId = created.id as string;
      byKey.set(key, categoryId);
    }
    assign(categoryId, tx.id);
  }

  let total = 0;
  for (const [categoryId, ids] of assignments) {
    const res = await db.transaction.updateMany({
      where: { id: { in: ids }, organizationId, categoryId: null },
      data: { categoryId },
    });
    total += res.count;
  }
  return total;
}
