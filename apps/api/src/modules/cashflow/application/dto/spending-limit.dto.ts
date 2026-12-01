import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class CreateSpendingLimitDto {
  @IsOptional()
  @IsUUID()
  costCenterId?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  monthlyAmount: number;
}

export class UpdateSpendingLimitDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  monthlyAmount: number;
}
