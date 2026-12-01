import { PrismaClient } from '@prisma/client';
import { todayUtcDate } from '../../../common/utils/month-range';

/**
 * Bills only changed to `atrasada` when someone touched a linked transaction, so an open
 * bill past its due date kept showing as `aberta`. Called before reading bills.
 * Partially paid bills stay `parcial`. Idempotent and cheap (indexed by org + status).
 */
export async function markOverdueBills(
  db: PrismaClient,
  organizationId: string,
): Promise<void> {
  await db.bill.updateMany({
    where: {
      organizationId,
      status: 'aberta',
      dueDate: { lt: todayUtcDate() },
    },
    data: { status: 'atrasada' },
  });
}
