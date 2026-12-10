import { Allow } from 'class-validator';
import {
  PUBLIC_FORM_VERIFIER,
  PublicFormRiskError,
  publicFormErrors,
} from '../../../../public-form-risk/application/verify-public-form';
import type {
  PublicFormAction,
  PublicFormVerifier,
} from '../../../../public-form-risk/application/verify-public-form';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPropertyOptional,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Header,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  LoginUseCasePort,
  LoginOutput,
} from '../../../application/ports/in/login.use-case';
import { TeacherSessionService } from '../../../application/services/teacher-session.service';
import {
  LoginInput,
  LOGIN_USE_CASE_PORT,
} from '../../../application/ports/in/login.use-case';
import type {
  RegisterUseCasePort,
  RegisterOutput,
} from '../../../application/ports/in/register.use-case';
import {
  RegisterInput,
  REGISTER_USE_CASE_PORT,
} from '../../../application/ports/in/register.use-case';
import type {
  LogoutUseCasePort,
  LogoutOutput,
} from '../../../application/ports/in/logout.use-case';
import { LOGOUT_USE_CASE_PORT } from '../../../application/ports/in/logout.use-case';
import { CurrentUser } from './current-user.decorator';
import type { CurrentUserData } from './current-user.decorator';
import { Public } from './public.decorator';
import {
  clearTeacherSessionCookie,
  hasTeacherSessionOrigin,
  requireTeacherSessionOrigin,
  setTeacherSessionCookie,
  teacherRefreshToken,
} from './teacher-session.cookie';

const tokenDocumentation = {
  type: String,
  maxLength: 4096,
  description: 'Fresh reCAPTCHA token, required when protection is enabled.',
};

class LoginRequest extends LoginInput {
  @Allow()
  @ApiPropertyOptional(tokenDocumentation)
  recaptchaToken?: unknown;
}

class RegisterRequest extends RegisterInput {
  @Allow()
  @ApiPropertyOptional(tokenDocumentation)
  recaptchaToken?: unknown;
}

const sessionGrantExample = {
  accessToken: '<signed-access-token>',
  accessExpiresIn: 900,
  session: {
    rememberMe: false,
    absoluteExpiresAt: '2026-12-08T22:00:00.000Z',
  },
};

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(LOGIN_USE_CASE_PORT)
    private readonly loginService: LoginUseCasePort,
    @Inject(REGISTER_USE_CASE_PORT)
    private readonly registerService: RegisterUseCasePort,
    @Inject(LOGOUT_USE_CASE_PORT)
    private readonly logoutService: LogoutUseCasePort,
    private readonly sessions: TeacherSessionService,
    @Inject(PUBLIC_FORM_VERIFIER)
    private readonly verifier: PublicFormVerifier,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Public()
  @ApiBadRequestResponse({ description: 'Invalid input or RECAPTCHA_REQUIRED' })
  @ApiForbiddenResponse({ description: 'RECAPTCHA_REJECTED' })
  @ApiServiceUnavailableResponse({ description: 'RECAPTCHA_UNAVAILABLE' })
  async register(
    @Body() { recaptchaToken, ...input }: RegisterRequest,
    @Req() request: Request,
  ): Promise<RegisterOutput> {
    await this.verify('teacher_register', recaptchaToken, request);
    return this.registerService.execute(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({
    summary: 'Sign in with account credentials',
    description:
      'Supply rememberMe as a boolean and an allowed Origin to issue a browser renewal cookie.',
  })
  @ApiOkResponse({
    description:
      'Access token and, for a browser session, session metadata and a renewal cookie.',
    content: {
      'application/json': {
        examples: {
          bearer: { value: { accessToken: '<signed-access-token>' } },
          session: { value: sessionGrantExample },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid or unknown request fields, or RECAPTCHA_REQUIRED',
  })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  @ApiForbiddenResponse({
    description:
      'Browser session Origin is missing or disallowed, or RECAPTCHA_REJECTED',
  })
  @ApiServiceUnavailableResponse({ description: 'RECAPTCHA_UNAVAILABLE' })
  async login(
    @Body() { recaptchaToken, ...input }: LoginRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginOutput> {
    await this.verify('teacher_login', recaptchaToken, request);
    if (input.rememberMe !== undefined) requireTeacherSessionOrigin(request);
    const result = await this.loginService.execute(input);
    if ('refreshToken' in result) {
      setTeacherSessionCookie(response, result);
      return result.response;
    }
    return result;
  }

  private async verify(
    action: PublicFormAction,
    token: unknown,
    request: Request,
  ) {
    try {
      await this.verifier.verify(action, token, request.headers.origin);
    } catch (error) {
      if (!(error instanceof PublicFormRiskError)) throw error;
      throw new HttpException(
        { code: error.code, message: error.message },
        publicFormErrors[error.code].status,
      );
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiCookieAuth('teacherRefresh')
  @ApiOperation({
    summary: 'Rotate the browser renewal cookie and issue an access token',
  })
  @ApiOkResponse({
    description: 'New access token and replacement browser renewal cookie.',
    schema: { example: sessionGrantExample },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, stale, expired, or revoked renewal cookie',
  })
  @ApiForbiddenResponse({ description: 'Origin is missing or disallowed' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    requireTeacherSessionOrigin(request);
    const grant = await this.sessions.renew(teacherRefreshToken(request));
    setTeacherSessionCookie(response, grant);
    return grant.response;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoke all sessions for the authenticated account',
  })
  @ApiOkResponse({ schema: { example: { success: true } } })
  @ApiUnauthorizedResponse({
    description: 'Missing, expired, or revoked access token',
  })
  async logout(
    @CurrentUser() user: CurrentUserData,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutOutput> {
    const result = await this.logoutService.execute({ userId: user.userId });
    if (hasTeacherSessionOrigin(request.get('Origin')))
      clearTeacherSessionCookie(response);
    return result;
  }

  @Post('session/logout')
  @HttpCode(HttpStatus.OK)
  @Public()
  @ApiCookieAuth('teacherRefresh')
  @ApiOperation({
    summary: 'Revoke all account sessions using the browser renewal cookie',
  })
  @ApiOkResponse({ schema: { example: { success: true } } })
  @ApiUnauthorizedResponse({
    description: 'Missing, stale, expired, or revoked renewal cookie',
  })
  @ApiForbiddenResponse({ description: 'Origin is missing or disallowed' })
  async logoutSession(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutOutput> {
    requireTeacherSessionOrigin(request);
    const result = await this.sessions.logout(teacherRefreshToken(request));
    clearTeacherSessionCookie(response);
    return result;
  }
}
