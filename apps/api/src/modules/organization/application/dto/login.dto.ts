import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsEnum } from 'class-validator';

export class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @IsNotEmpty()
  password: string;
}

export enum ProviderDto {
  google = 'google',
  facebook = 'facebook',
  apple = 'apple',
}

export class SocialLoginDto {
  @IsEnum(ProviderDto)
  provider: ProviderDto;

  @IsNotEmpty()
  providerId: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @IsNotEmpty()
  name: string;
}
