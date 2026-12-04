import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export enum RuleTransactionTypeDto {
  entrada = 'entrada',
  saida = 'saida',
}

export class CreateCategoryRuleDto {
  @IsString()
  @MinLength(2)
  pattern: string;

  @IsUUID()
  categoryId: string;

  /** Also sets this cost center on matching transactions that have none. */
  @IsOptional()
  @IsUUID()
  costCenterId?: string;

  @IsOptional()
  @IsEnum(RuleTransactionTypeDto)
  transactionType?: RuleTransactionTypeDto;
}
