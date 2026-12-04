import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
  IsString,
  IsEmail,
  MinLength,
} from 'class-validator';
import { OrganizationType, UserRole } from '@prisma/client';
import { IsDocument } from '../../../../common/validators/document.validator';

export class CreateOrganizationDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsEnum(OrganizationType)
  type: OrganizationType;

  @IsOptional()
  @IsString()
  document?: string;
}

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(OrganizationType)
  type?: OrganizationType;

  @IsOptional()
  @IsString()
  document?: string;

  /** Day of the month a budget month starts on (1-28). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  cycleStartDay?: number;
}

export class AddMemberDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  @IsDocument({ message: 'O CPF informado não é válido.' })
  document: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @IsEnum(UserRole)
  role: UserRole;
}
