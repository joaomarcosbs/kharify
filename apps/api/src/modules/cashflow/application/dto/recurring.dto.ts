import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export enum RecurringTypeDto {
  entrada = 'entrada',
  saida = 'saida',
}

/** Identifies a detected series; amounts always come from the server-side detection. */
export class RecurringTargetDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  key: string;

  @IsEnum(RecurringTypeDto)
  type: RecurringTypeDto;
}
