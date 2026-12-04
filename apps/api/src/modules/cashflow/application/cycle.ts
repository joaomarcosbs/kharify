import { PrismaClient } from '@prisma/client';
import {
  clampCycleStartDay,
  monthRange,
  MonthRange,
} from '../../../common/utils/month-range';

/** Day of the month the organization's budget month starts on (1 = calendar month). */
export async function getCycleStartDay(
  db: Pick<PrismaClient, 'organization'>,
  organizationId: string,
): Promise<number> {
  const org = await db.organization.findUnique({
    where: { id: organizationId },
    select: { cycleStartDay: true },
  });
  return clampCycleStartDay(org?.cycleStartDay ?? 1);
}

/** Budget month ranges, oldest first, ending at the current one. */
export async function cycleRanges(
  db: Pick<PrismaClient, 'organization'>,
  organizationId: string,
  count: number,
): Promise<MonthRange[]> {
  const startDay = await getCycleStartDay(db, organizationId);
  return Array.from({ length: count }, (_, i) =>
    monthRange(count - 1 - i, new Date(), undefined, startDay),
  );
}
