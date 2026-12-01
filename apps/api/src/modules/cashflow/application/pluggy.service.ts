import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { categorizeUncategorized } from './categorization';
import { RegisterPluggyItemDto } from './dto/pluggy.dto';
import {
  AccountType,
  TransactionType,
  TransactionOrigin,
} from '@prisma/client';
import axios from 'axios';
import {
  PluggyTransactionLike,
  bankAccountName,
  cardAccountFields,
  cardAccountName,
  cardTransactionFields,
  detectCardPaymentIds,
  pluggyCategoryOf,
  resolveAccountName,
} from '../domain/pluggy-mapping';

const MOCK_API_KEY = 'mock-sandbox-pluggy-key';
const MAX_PAGES = 40;
const REQUEST_TIMEOUT_MS = 20000;
const ITEM_POLL_INTERVAL_MS = 3000;
const ITEM_POLL_TIMEOUT_MS = 45000;

/** Item statuses meaning "Pluggy is still collecting data from the bank". */
const ITEM_IN_PROGRESS = [
  'UPDATING',
  'LOGIN_IN_PROGRESS',
  'CREATING',
  'MERGING',
];

const ITEM_ERROR_MESSAGES: Record<string, string> = {
  LOGIN_ERROR:
    'A Pluggy não conseguiu autenticar no banco. Reconecte a instituição no Meu Pluggy.',
  WAITING_USER_INPUT:
    'O banco pediu uma ação sua (ex.: código MFA). Conclua no Meu Pluggy e sincronize de novo.',
  ERROR: 'A Pluggy reportou um erro ao coletar os dados deste banco.',
};

@Injectable()
export class PluggyService {
  private readonly logger = new Logger(PluggyService.name);
  private readonly baseUrl = 'https://api.pluggy.ai';

  constructor(private readonly prisma: PrismaService) {}

  /** RLS-scoped client when a request context exists; plain client otherwise (webhooks). */
  private get db(): any {
    try {
      return this.prisma.rls;
    } catch {
      return this.prisma;
    }
  }

  private get mockEnabled(): boolean {
    return process.env.PLUGGY_MOCK === 'true';
  }

  private errorMessage(err: any): string {
    return err?.response?.data?.message || err?.message || 'erro desconhecido';
  }

  /**
   * Returns a Pluggy API key. Mock data is only used when PLUGGY_MOCK=true;
   * otherwise missing/invalid credentials fail loudly instead of faking data.
   */
  private async getPluggyApiKey(): Promise<string> {
    if (this.mockEnabled) {
      this.logger.warn('PLUGGY_MOCK=true: using fake Pluggy data');
      return MOCK_API_KEY;
    }

    const clientId = process.env.PLUGGY_CLIENT_ID;
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        'Credenciais da Pluggy não configuradas. Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET (ou PLUGGY_MOCK=true para dados de teste).',
      );
    }

    try {
      const response = await axios.post(
        `${this.baseUrl}/auth`,
        { clientId, clientSecret },
        { timeout: REQUEST_TIMEOUT_MS },
      );
      return response.data.apiKey;
    } catch (err: any) {
      this.logger.error(
        `Failed to obtain Pluggy API key: ${this.errorMessage(err)}`,
      );
      throw new BadRequestException(
        `Falha ao autenticar na Pluggy (verifique PLUGGY_CLIENT_ID/SECRET): ${this.errorMessage(err)}`,
      );
    }
  }

  private pluggyGet<T = any>(
    apiKey: string,
    path: string,
    params?: Record<string, any>,
  ) {
    return axios.get<T>(`${this.baseUrl}${path}`, {
      headers: { 'X-API-KEY': apiKey },
      params,
      timeout: REQUEST_TIMEOUT_MS,
    });
  }

  async createConnectToken(organizationId: string) {
    const apiKey = await this.getPluggyApiKey();

    if (apiKey === MOCK_API_KEY) {
      return {
        accessToken: `mock-connect-token-${organizationId}-${Date.now()}`,
        sandbox: true,
      };
    }

    try {
      const response = await axios.post(
        `${this.baseUrl}/connect_token`,
        { clientUserId: organizationId },
        { headers: { 'X-API-KEY': apiKey }, timeout: REQUEST_TIMEOUT_MS },
      );
      return response.data;
    } catch (err: any) {
      throw new BadRequestException(
        `Pluggy connect token generation failed: ${this.errorMessage(err)}`,
      );
    }
  }

  async registerItem(organizationId: string, dto: RegisterPluggyItemDto) {
    const apiKey = await this.getPluggyApiKey();

    let connectorId = dto.connectorId;
    let connectorName = dto.connectorName;
    let status = 'UPDATED';

    if (apiKey !== MOCK_API_KEY) {
      // The item must exist in the Pluggy account tied to our credentials.
      try {
        const resp = await this.pluggyGet(
          apiKey,
          `/items/${encodeURIComponent(dto.itemId)}`,
        );
        connectorId = resp.data?.connector?.id ?? connectorId;
        connectorName = resp.data?.connector?.name ?? connectorName;
        status = resp.data?.status ?? status;
      } catch (err: any) {
        const code = err?.response?.status;
        if (code === 404 || code === 400) {
          throw new BadRequestException(
            'Item ID não encontrado. Confira o ID no Meu Pluggy e se as credenciais pertencem à mesma conta.',
          );
        }
        throw new BadRequestException(
          `Não foi possível consultar a Pluggy: ${this.errorMessage(err)}`,
        );
      }
    }

    connectorName = connectorName || 'Banco Conectado (Open Finance)';
    connectorId = connectorId || 0;

    const existing = await this.db.pluggyItem.findUnique({
      where: { pluggyItemId: dto.itemId },
    });
    if (existing && existing.organizationId !== organizationId) {
      throw new ConflictException(
        'Este Item ID já está vinculado a outra organização.',
      );
    }

    const item = existing
      ? await this.db.pluggyItem.update({
          where: { id: existing.id },
          data: { connectorId, connectorName, status },
        })
      : await this.db.pluggyItem.create({
          data: {
            organizationId,
            pluggyItemId: dto.itemId,
            connectorId,
            connectorName,
            status,
          },
        });

    // Errors propagate so the user sees why; the item stays listed and can be re-synced.
    const sync = await this.syncItem(organizationId, dto.itemId);
    return { ...item, sync };
  }

  /** Polls the Pluggy item until it stops updating; throws if it ended in an error state. */
  private async waitForItemReady(apiKey: string, pluggyItemId: string) {
    const deadline = Date.now() + ITEM_POLL_TIMEOUT_MS;

    for (;;) {
      const resp = await this.pluggyGet(
        apiKey,
        `/items/${encodeURIComponent(pluggyItemId)}`,
      );
      const data = resp.data;
      const status: string = data?.status;

      if (!ITEM_IN_PROGRESS.includes(status)) {
        if (ITEM_ERROR_MESSAGES[status]) {
          const detail = data?.error?.message ? ` (${data.error.message})` : '';
          const e: any = new BadRequestException(
            ITEM_ERROR_MESSAGES[status] + detail,
          );
          e.pluggyStatus = status;
          throw e;
        }
        return data;
      }

      if (Date.now() >= deadline) {
        const e: any = new BadRequestException(
          'A Pluggy ainda está coletando os dados do banco. Tente sincronizar novamente em alguns minutos.',
        );
        e.pluggyStatus = 'UPDATING';
        throw e;
      }
      await new Promise((r) => setTimeout(r, ITEM_POLL_INTERVAL_MS));
    }
  }

  /**
   * Lists every transaction of an account with Pluggy's v2 cursor pagination
   * (GET /transactions is deprecated). `next` is a ready-to-use query string that
   * already contains accountId, and is null on the last page.
   */
  private async fetchAllTransactions(
    apiKey: string,
    accountId: string,
  ): Promise<any[]> {
    const all: any[] = [];
    let path: string | null =
      `/v2/transactions?accountId=${encodeURIComponent(accountId)}`;

    for (let page = 0; path && page < MAX_PAGES; page++) {
      const resp = await this.pluggyGet(apiKey, path);
      const results = resp.data?.results ?? [];
      all.push(...results);

      const next: unknown = resp.data?.next;
      path =
        typeof next === 'string' && next ? `/v2/transactions${next}` : null;
    }
    return all;
  }

  private mapAccountType(pAcc: any): AccountType {
    if (pAcc.type === 'CREDIT' || pAcc.subtype === 'CREDIT_CARD')
      return AccountType.cartao;
    return AccountType.conta;
  }

  /** Net effect of an account's transactions, mirroring AccountsService balance math. */
  private async netTransactions(
    accountId: string,
    organizationId: string,
  ): Promise<number> {
    const db = this.db;
    const sum = async (where: any) =>
      Number(
        (await db.transaction.aggregate({ where, _sum: { amount: true } }))._sum
          .amount ?? 0,
      );

    const incomes = await sum({
      accountId,
      organizationId,
      isPending: false,
      type: 'entrada',
    });
    const expenses = await sum({
      accountId,
      organizationId,
      isPending: false,
      type: { in: ['saida', 'transferencia'] },
    });
    const transfersIn = await sum({
      accountIdDest: accountId,
      organizationId,
      isPending: false,
      type: 'transferencia',
    });
    return incomes - expenses + transfersIn;
  }

  async syncItem(organizationId: string, pluggyItemId: string) {
    const item = await this.db.pluggyItem.findFirst({
      where: { pluggyItemId, organizationId },
    });

    if (!item) {
      throw new NotFoundException('Pluggy bank connection item not found');
    }

    const apiKey = await this.getPluggyApiKey();

    if (apiKey === MOCK_API_KEY) {
      return this.syncMockSandboxItem(organizationId, item);
    }

    try {
      const pluggyItem = await this.waitForItemReady(apiKey, pluggyItemId);

      const accountsResp = await this.pluggyGet(apiKey, '/accounts', {
        itemId: pluggyItemId,
      });
      const rawAccounts = accountsResp.data?.results ?? accountsResp.data;
      const pluggyAccounts: any[] = Array.isArray(rawAccounts)
        ? rawAccounts
        : [];
      let totalTransactionsSynced = 0;

      // Phase 1: fetch every account's transactions first, so invoice payments can be
      // matched across accounts (card credit <-> bank debit).
      const transactionsByAccount = new Map<string, PluggyTransactionLike[]>();
      for (const pAcc of pluggyAccounts) {
        transactionsByAccount.set(
          pAcc.id,
          await this.fetchAllTransactions(apiKey, pAcc.id),
        );
      }
      const cardPaymentIds = detectCardPaymentIds(
        pluggyAccounts.map((account) => ({
          account,
          transactions: transactionsByAccount.get(account.id) ?? [],
        })),
      );

      // Phase 2: write accounts and transactions.
      for (const pAcc of pluggyAccounts) {
        const accountType = this.mapAccountType(pAcc);
        const isCard = accountType === AccountType.cartao;
        const desiredName = isCard
          ? cardAccountName(pAcc)
          : bankAccountName(pAcc, item.connectorName);
        const cardFields = isCard ? cardAccountFields(pAcc) : {};

        let localAccount = await this.db.account.findFirst({
          where: { pluggyAccountId: pAcc.id, organizationId },
        });

        if (!localAccount) {
          localAccount = await this.db.account.create({
            data: {
              organizationId,
              name: desiredName,
              type: accountType,
              initialBalance: 0,
              initialBalanceDate: new Date(),
              pluggyAccountId: pAcc.id,
              pluggyItemId,
              ...cardFields,
            },
          });
        } else {
          localAccount = await this.db.account.update({
            where: { id: localAccount.id },
            data: {
              pluggyItemId,
              // Never overwrite a name the user edited.
              name: resolveAccountName(localAccount.name, pAcc, desiredName),
              ...cardFields,
            },
          });
        }

        // Pending transactions are kept (so the open card invoice is visible) but flagged:
        // balances and reports ignore them until the bank posts them.
        const all = transactionsByAccount.get(pAcc.id) ?? [];
        const pendingIds = all
          .filter((t) => t.status === 'PENDING')
          .map((t) => t.id);

        // A row that is no longer pending (posted under a new id, or cancelled) goes away.
        await this.db.transaction.deleteMany({
          where: {
            organizationId,
            accountId: localAccount.id,
            origin: TransactionOrigin.open_finance,
            isPending: true,
            pluggyTransactionId: { notIn: pendingIds },
          },
        });

        const fieldsFor = (pTx: PluggyTransactionLike) => ({
          isCardPayment: cardPaymentIds.has(pTx.id),
          isPending: pTx.status === 'PENDING',
          pluggyCategory: pluggyCategoryOf(pTx),
          ...(isCard
            ? cardTransactionFields(pTx)
            : {
                invoiceMonth: null,
                installmentNumber: null,
                installmentTotal: null,
              }),
        });

        if (all.length > 0) {
          const result = await this.db.transaction.createMany({
            data: all.map((pTx) => ({
              organizationId,
              accountId: localAccount.id,
              type:
                pTx.type === 'DEBIT'
                  ? TransactionType.saida
                  : TransactionType.entrada,
              amount: Math.abs(Number(pTx.amount || 0)),
              date: pTx.date ? new Date(pTx.date) : new Date(),
              description:
                pTx.description ||
                pTx.descriptionRaw ||
                'Transação Open Finance',
              origin: TransactionOrigin.open_finance,
              pluggyTransactionId: pTx.id,
              ...fieldsFor(pTx),
            })),
            skipDuplicates: true,
          });
          totalTransactionsSynced += result.count;

          // Rows imported by an earlier version lack the invoice/payment data: fill them in.
          const existing = await this.db.transaction.findMany({
            where: {
              organizationId,
              accountId: localAccount.id,
              pluggyTransactionId: { in: all.map((t) => t.id) },
            },
            select: {
              id: true,
              pluggyTransactionId: true,
              invoiceMonth: true,
              installmentNumber: true,
              installmentTotal: true,
              isCardPayment: true,
              isPending: true,
              pluggyCategory: true,
            },
          });
          const byPluggyId = new Map(all.map((t) => [t.id, t] as const));
          for (const row of existing) {
            const pTx = row.pluggyTransactionId
              ? byPluggyId.get(row.pluggyTransactionId)
              : undefined;
            if (!pTx) continue;
            const desired = fieldsFor(pTx);
            const changed =
              row.invoiceMonth !== desired.invoiceMonth ||
              row.installmentNumber !== desired.installmentNumber ||
              row.installmentTotal !== desired.installmentTotal ||
              row.isCardPayment !== desired.isCardPayment ||
              row.isPending !== desired.isPending ||
              row.pluggyCategory !== desired.pluggyCategory;
            if (changed) {
              await this.db.transaction.update({
                where: { id: row.id },
                data: desired,
              });
            }
          }
        }

        // Reconcile: pick initialBalance so that (initial + transactions) equals the
        // bank's current balance. Credit cards report the amount owed, so it is negated.
        if (pAcc.balance != null) {
          const bankBalance = Number(pAcc.balance);
          const target = isCard ? -bankBalance : bankBalance;
          const net = await this.netTransactions(
            localAccount.id,
            organizationId,
          );
          await this.db.account.update({
            where: { id: localAccount.id },
            data: {
              initialBalance: Math.round((target - net) * 100) / 100,
            },
          });
        }
      }

      // Categorization must never break a sync: failures are only logged.
      try {
        await categorizeUncategorized(this.db, organizationId);
      } catch (err: any) {
        this.logger.warn(`Categorization failed: ${this.errorMessage(err)}`);
      }

      await this.db.pluggyItem.update({
        where: { id: item.id },
        data: {
          status: pluggyItem?.status || 'UPDATED',
          connectorName: pluggyItem?.connector?.name ?? item.connectorName,
          lastSyncedAt: new Date(),
        },
      });

      return {
        success: true,
        syncedAccounts: pluggyAccounts.length,
        syncedTransactions: totalTransactionsSynced,
      };
    } catch (err: any) {
      const message = this.errorMessage(err);
      this.logger.error(`Pluggy sync failed: ${message}`);
      await this.db.pluggyItem.update({
        where: { id: item.id },
        data: { status: err?.pluggyStatus || 'SYNC_ERROR' },
      });
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Falha ao sincronizar dados da Pluggy: ${message}`,
      );
    }
  }

  private async syncMockSandboxItem(organizationId: string, item: any) {
    const mockAccountId = `mock-acc-${item.pluggyItemId}`;

    let localAccount = await this.db.account.findFirst({
      where: { pluggyAccountId: mockAccountId, organizationId },
    });

    if (!localAccount) {
      localAccount = await this.db.account.create({
        data: {
          organizationId,
          name: `${item.connectorName} Conta Corrente`,
          type: AccountType.conta,
          initialBalance: 2850.5,
          initialBalanceDate: new Date(),
          pluggyAccountId: mockAccountId,
          pluggyItemId: item.pluggyItemId,
        },
      });
    }

    const mockTransactions = [
      {
        id: `mock-tx-1-${item.pluggyItemId}`,
        type: TransactionType.entrada,
        amount: 3500.0,
        description: 'TED Recebida - Prestação de Serviços',
        date: new Date(),
      },
      {
        id: `mock-tx-2-${item.pluggyItemId}`,
        type: TransactionType.saida,
        amount: 189.9,
        description: 'Supermercado Pão de Açúcar',
        date: new Date(Date.now() - 86400000),
      },
      {
        id: `mock-tx-3-${item.pluggyItemId}`,
        type: TransactionType.saida,
        amount: 45.0,
        description: 'Posto Shell Combustível',
        date: new Date(Date.now() - 172800000),
      },
    ];

    const result = await this.db.transaction.createMany({
      data: mockTransactions.map((tx) => ({
        organizationId,
        accountId: localAccount.id,
        type: tx.type,
        amount: tx.amount,
        date: tx.date,
        description: tx.description,
        origin: TransactionOrigin.open_finance,
        pluggyTransactionId: tx.id,
      })),
      skipDuplicates: true,
    });

    await this.db.pluggyItem.update({
      where: { id: item.id },
      data: { status: 'UPDATED', lastSyncedAt: new Date() },
    });

    return {
      success: true,
      syncedAccounts: 1,
      syncedTransactions: result.count,
      sandbox: true,
    };
  }

  async syncItemById(organizationId: string, id: string) {
    const item = await this.db.pluggyItem.findFirst({
      where: { id, organizationId },
    });

    if (!item) {
      throw new NotFoundException('Pluggy bank connection item not found');
    }

    return this.syncItem(organizationId, item.pluggyItemId);
  }

  /**
   * Webhooks are disabled unless PLUGGY_WEBHOOK_SECRET is set; the caller must then
   * send the same value as ?token=... in the webhook URL registered on Pluggy.
   */
  private assertWebhookToken(token?: string) {
    const secret = process.env.PLUGGY_WEBHOOK_SECRET;
    if (!secret) throw new ForbiddenException('Webhook disabled');

    const a = Buffer.from(token ?? '');
    const b = Buffer.from(secret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid webhook token');
    }
  }

  async handleWebhook(payload: any, token?: string) {
    this.assertWebhookToken(token);

    const { event, itemId } = payload ?? {};
    if (!itemId)
      return { success: true, message: 'Ignored payload without itemId' };

    // RLS hides pluggy_items until the tenant is known, so resolve the owner first.
    const organizationId = await this.prisma.findPluggyItemOrganization(itemId);

    if (organizationId) {
      await this.prisma.runWithOrganization(organizationId, async () => {
        const existingItem = await this.db.pluggyItem.findFirst({
          where: { pluggyItemId: itemId, organizationId },
        });
        if (!existingItem) return;

        if (event === 'item/error') {
          await this.db.pluggyItem.update({
            where: { id: existingItem.id },
            data: { status: 'ERROR' },
          });
        } else if (
          event === 'transactions/created' ||
          event === 'item/updated' ||
          event === 'item/created'
        ) {
          // Fire-and-forget, but inside the same tenant context.
          this.prisma
            .runWithOrganization(organizationId, () =>
              this.syncItem(organizationId, itemId),
            )
            .catch((err) => {
              this.logger.error(
                `Webhook auto-sync failed for item ${itemId}: ${err.message}`,
              );
            });
        }
      });
    }

    return { success: true, event, itemId };
  }

  async getItems(organizationId: string) {
    return this.db.pluggyItem.findMany({
      where: { organizationId },
      include: {
        accounts: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteItem(organizationId: string, id: string) {
    const item = await this.db.pluggyItem.findFirst({
      where: { id, organizationId },
    });

    if (!item) {
      throw new NotFoundException('Pluggy bank connection item not found');
    }

    // With Meu Pluggy, deleting the item remotely also removes it from the user's
    // meu.pluggy.ai portal, so that only happens when explicitly enabled.
    if (
      process.env.PLUGGY_REVOKE_ON_DISCONNECT === 'true' &&
      !this.mockEnabled
    ) {
      try {
        const apiKey = await this.getPluggyApiKey();
        await axios.delete(`${this.baseUrl}/items/${item.pluggyItemId}`, {
          headers: { 'X-API-KEY': apiKey },
          timeout: REQUEST_TIMEOUT_MS,
        });
      } catch (err: any) {
        this.logger.warn(
          `Pluggy API item deletion returned warning: ${this.errorMessage(err)}`,
        );
      }
    }

    await this.db.account.updateMany({
      where: { pluggyItemId: item.pluggyItemId, organizationId },
      data: { pluggyItemId: null },
    });

    await this.db.pluggyItem.delete({
      where: { id: item.id },
    });

    return { message: 'Bank item connection deleted successfully' };
  }
}
