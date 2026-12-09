import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class LoginInput {
  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  password!: string;

  @ApiPropertyOptional({
    description:
      'Supply false for a standard browser session or true for a persistent session.',
  })
  @ValidateIf((_input, value) => value !== undefined)
  @IsBoolean()
  rememberMe?: boolean;
}

export interface LoginOutput {
  accessToken: string;
}

export interface TeacherSessionGrant {
  response: LoginOutput & {
    accessExpiresIn: number;
    session: {
      rememberMe: boolean;
      absoluteExpiresAt: string;
    };
  };
  refreshToken: string;
}

export const LOGIN_USE_CASE_PORT = Symbol('LOGIN_USE_CASE_PORT');
export interface LoginUseCasePort {
  execute(input: LoginInput): Promise<LoginOutput | TeacherSessionGrant>;
}
