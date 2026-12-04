import {
  IsEnum,
  IsInt,
  IsNumber,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  IsPositive,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum TransactionTypeDto {
  entrada = 'entrada',
  saida = 'saida',
  transferencia = 'transferencia',
}

export enum TransactionOriginDto {
  manual = 'manual',
  open_finance = 'open_finance',
  recorrente = 'recorrente',
}

export class CreateTransactionDto {
  @IsEnum(TransactionTypeDto)
  type: TransactionTypeDto;

  @IsUUID()
  accountId: string;

  @IsOptional()
  @IsUUID()
  accountIdDest?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  costCenterId?: string;

  @IsOptional()
  @IsUUID()
  billId?: string;

  @IsOptional()
  @IsUUID()
  debtId?: string;

  @IsNumber()
  @IsPositive()
  amount: number;

  @IsDateString()
  date: string;

  @IsOptional()
  description?: string;

  @IsOptional()
  @IsEnum(TransactionOriginDto)
  origin?: TransactionOriginDto;
}

export class UpdateTransactionDto {
  @IsOptional()
  @IsEnum(TransactionTypeDto)
  type?: TransactionTypeDto;

  @IsOptional()
  @IsUUID()
  accountId?: string;

  @IsOptional()
  @IsUUID()
  accountIdDest?: string;

  @IsOptional()
  @IsUUID()
  /** `null` clears it; omitted keeps the stored value. */
  categoryId?: string | null;

  @IsOptional()
  @IsUUID()
  costCenterId?: string | null;

  @IsOptional()
  @IsUUID()
  billId?: string;

  @IsOptional()
  @IsUUID()
  debtId?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  amount?: number;

  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  description?: string;

  @IsOptional()
  @IsEnum(TransactionOriginDto)
  origin?: TransactionOriginDto;
}

export class ListTransactionsQueryDto {
  /** Maximum number of rows (newest first). Omit to get everything. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  /** Only transactions that leave from or arrive at this account. */
  @IsOptional()
  @IsUUID()
  accountId?: string;

  /** Case-insensitive text search in the description. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Budget month "YYYY-MM" (see the organization's cycle start day). */
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' })
  month?: string;
}
