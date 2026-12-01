import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { CreateAccountDto, UpdateAccountDto } from './dto/account.dto';
import { Account } from '../domain/account.entity';
import { computeAccountBalances } from './account-balances';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  private toEntity(
    row: {
      id: string;
      name: string;
      type: string;
      initialBalance: unknown;
      initialBalanceDate: Date;
      createdAt: Date;
      creditLimit?: unknown;
      availableCreditLimit?: unknown;
      billDueDate?: Date | null;
      minimumPayment?: unknown;
      cardBrand?: string | null;
      cardLevel?: string | null;
      cardLast4?: string | null;
    },
    balance: number,
  ): Account {
    const decimal = (value: unknown) =>
      value === null || value === undefined ? null : Number(value);

    const entity = new Account(
      row.id,
      row.name,
      row.type as Account['type'],
      Number(row.initialBalance),
      row.initialBalanceDate,
      balance,
      row.createdAt,
    );
    entity.setCardDetails({
      creditLimit: decimal(row.creditLimit),
      availableCreditLimit: decimal(row.availableCreditLimit),
      billDueDate: row.billDueDate ?? null,
      minimumPayment: decimal(row.minimumPayment),
      cardBrand: row.cardBrand ?? null,
      cardLevel: row.cardLevel ?? null,
      cardLast4: row.cardLast4 ?? null,
    });
    return entity;
  }

  async create(
    organizationId: string,
    dto: CreateAccountDto,
  ): Promise<Account> {
    const data = await this.prisma.rls.account.create({
      data: {
        name: dto.name,
        type: dto.type,
        initialBalance: dto.initialBalance,
        initialBalanceDate: new Date(dto.initialBalanceDate),
        organizationId,
      },
    });

    return this.toEntity(data, Number(data.initialBalance));
  }

  async findAll(organizationId: string): Promise<Account[]> {
    const accounts = await this.prisma.rls.account.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
    });

    const balances = await computeAccountBalances(
      this.prisma.rls,
      organizationId,
      accounts,
    );

    return accounts.map((acc) => this.toEntity(acc, balances.get(acc.id) ?? 0));
  }

  async findOne(organizationId: string, id: string): Promise<Account> {
    const account = await this.prisma.rls.account.findFirst({
      where: { id, organizationId },
    });

    if (!account) throw new NotFoundException('Account not found');

    const balance = await this.calculateAccountBalance(
      account.id,
      Number(account.initialBalance),
      organizationId,
    );

    return this.toEntity(account, balance);
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateAccountDto,
  ): Promise<Account> {
    await this.findOne(organizationId, id);

    const updated = await this.prisma.rls.account.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
      },
    });

    return this.findOne(organizationId, updated.id);
  }

  async remove(organizationId: string, id: string): Promise<void> {
    await this.findOne(organizationId, id);
    await this.prisma.rls.account.delete({ where: { id } });
  }

  private async calculateAccountBalance(
    accountId: string,
    initialBalance: number,
    organizationId: string,
  ): Promise<number> {
    const rlsClient = this.prisma.rls;

    const incomes = await rlsClient.transaction.aggregate({
      where: { accountId, organizationId, isPending: false, type: 'entrada' },
      _sum: { amount: true },
    });

    const expenses = await rlsClient.transaction.aggregate({
      where: {
        accountId,
        organizationId,
        isPending: false,
        type: { in: ['saida', 'transferencia'] },
      },
      _sum: { amount: true },
    });

    const transfersIn = await rlsClient.transaction.aggregate({
      where: {
        accountIdDest: accountId,
        organizationId,
        isPending: false,
        type: 'transferencia',
      },
      _sum: { amount: true },
    });

    const sumIncomes = Number(incomes._sum.amount || 0);
    const sumExpenses = Number(expenses._sum.amount || 0);
    const sumTransfersIn = Number(transfersIn._sum.amount || 0);

    return initialBalance + sumIncomes + sumTransfersIn - sumExpenses;
  }
}
