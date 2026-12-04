import {
  categoryKindFor,
  matchRule,
  normalizeText,
} from '../domain/categorization';

/**
 * Fills `categoryId` on transactions that have none, never touching ones the user (or an
 * earlier run) already categorized:
 *   1. the organization's rules (description contains pattern); a rule with a cost
 *      center also fills `costCenterId` on matching transactions that have none;
 *   2. Pluggy's own category, mapped to an organization category with the same name and
 *      kind (created on the fly, as "necessario", when it does not exist yet).
 * Invoice payments and transfers are internal movement and stay uncategorized.
 * Returns how many transactions were changed.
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
        // Rows missing only the cost center matter when some rule can fill it.
        OR: [{ categoryId: null }, { costCenterId: null }],
        isCardPayment: false,
        type: { in: ['entrada', 'saida'] },
      },
      select: {
        id: true,
        description: true,
        type: true,
        pluggyCategory: true,
        categoryId: true,
        costCenterId: true,
      },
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
  const costCenterAssignments = new Map<string, string[]>();
  const touched = new Set<string>();

  for (const tx of transactions) {
    const rule = matchRule(rules, tx);
    if (rule) {
      if (!tx.categoryId) {
        assign(rule.categoryId, tx.id);
        touched.add(tx.id);
      }
      if (rule.costCenterId && !tx.costCenterId) {
        const list = costCenterAssignments.get(rule.costCenterId);
        if (list) list.push(tx.id);
        else costCenterAssignments.set(rule.costCenterId, [tx.id]);
        touched.add(tx.id);
      }
      continue;
    }
    if (tx.categoryId) continue;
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
    touched.add(tx.id);
  }

  for (const [costCenterId, ids] of costCenterAssignments) {
    await db.transaction.updateMany({
      where: { id: { in: ids }, organizationId, costCenterId: null },
      data: { costCenterId },
    });
  }

  for (const [categoryId, ids] of assignments) {
    await db.transaction.updateMany({
      where: { id: { in: ids }, organizationId, categoryId: null },
      data: { categoryId },
    });
  }
  return touched.size;
}
