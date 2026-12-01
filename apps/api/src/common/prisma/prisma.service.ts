import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly cls: ClsService) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const adapter = new PrismaPg(pool as any);
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Runs `fn` with `organizationId` as the active tenant, for code that has no HTTP
   * request context (e.g. webhooks). Everything reached through `this.rls` inside
   * `fn` is scoped to that organization.
   */
  async runWithOrganization<T>(
    organizationId: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    return this.cls.run(async () => {
      this.cls.set('organizationId', organizationId);
      return fn();
    });
  }

  /**
   * Resolves which organization owns a Pluggy item without needing a tenant context.
   * Backed by a SECURITY DEFINER SQL function, because RLS hides pluggy_items until the
   * organization is known — and a webhook only knows the item id.
   */
  async findPluggyItemOrganization(
    pluggyItemId: string,
  ): Promise<string | null> {
    const rows = await this.$queryRaw<Array<{ org: string | null }>>`
      SELECT pluggy_item_organization(${pluggyItemId}) AS org`;
    return rows[0]?.org ?? null;
  }

  /**
   * Returns a Prisma Client extended with Row Level Security.
   * It uses the organizationId from the current AsyncLocalStorage context.
   */
  get rls() {
    const organizationId = this.cls.get('organizationId');

    if (!organizationId) {
      return this;
    }

    // Strict validation: allow only UUID formatted organization IDs to avoid injection
    const uuidRegex =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
    if (!uuidRegex.test(organizationId)) {
      throw new Error('Invalid organizationId format');
    }

    return this.$extends({
      query: {
        $allModels: {
          $allOperations: async ({ args, query }) => {
            const [, result] = await this.$transaction([
              this
                .$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId}, TRUE)`,
              query(args),
            ]);
            return result;
          },
        },
      },
    }) as unknown as PrismaClient; // Cast block to keep compatible with regular types
  }
}
