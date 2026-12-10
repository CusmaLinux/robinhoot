import {
  Allow,
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { TeacherVerificationService } from '../../../application/services/teacher-verification.service';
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
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiProperty,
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
  BadRequestException,
  Body,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Header,
  Req,
  Res,
  ServiceUnavailableException,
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

const proofPattern = /^[A-Za-z0-9_-]{43}$/;

class RegisterRequest extends RegisterInput {
  @ApiPropertyOptional({
    description:
      '32 random bytes encoded as base64url, required in verification mode.',
  })
  @ValidateIf((_input, value) => value !== undefined)
  @IsString()
  @Matches(proofPattern)
  browserKey?: string;

  @Allow()
  @ApiPropertyOptional(tokenDocumentation)
  recaptchaToken?: unknown;
}

class BrowserProofRequest {
  @ApiProperty({ description: 'The browser key used to start registration.' })
  @IsString()
  @Matches(proofPattern)
  browserKey!: string;
}

class ResendVerificationRequest extends BrowserProofRequest {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @Allow()
  @ApiPropertyOptional(tokenDocumentation)
  recaptchaToken?: unknown;
}

class VerifyRegistrationRequest extends BrowserProofRequest {
  @ApiProperty({
    description: 'The token from the emailed verification URL fragment.',
  })
  @IsString()
  @Matches(proofPattern)
  token!: string;
}

const registrationAccepted = {
  description: 'Request acknowledged. Delivery and eligibility are private.',
  schema: { example: { status: 'accepted' } },
};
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
    private readonly teacherVerification: TeacherVerificationService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiAcceptedResponse(registrationAccepted)
  @ApiCreatedResponse({ description: 'Account created in local legacy mode' })
  @ApiBadRequestResponse({ description: 'Invalid input or RECAPTCHA_REQUIRED' })
  @ApiForbiddenResponse({
    description: 'Origin not allowed or RECAPTCHA_REJECTED',
  })
  @ApiServiceUnavailableResponse({
    description: 'Registration closed or RECAPTCHA_UNAVAILABLE',
  })
  async register(
    @Body() { recaptchaToken, browserKey, ...input }: RegisterRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RegisterOutput | { status: 'accepted' }> {
    const mode = this.teacherVerification.policy.mode;
    if (mode === 'closed') {
      throw new ServiceUnavailableException(
        'Teacher registration is unavailable',
      );
    }
    if (mode === 'verification') requireTeacherSessionOrigin(request);
    await this.verify('teacher_register', recaptchaToken, request);

    if (mode === 'verification') {
      if (!browserKey) throw new BadRequestException('browserKey is required');
      return this.teacherVerification.register(
        input.email,
        input.password,
        browserKey,
      );
    }

    response.status(HttpStatus.CREATED);
    return this.registerService.execute(input);
  }

  @Post('register/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiAcceptedResponse(registrationAccepted)
  @ApiForbiddenResponse({
    description: 'Origin not allowed or RECAPTCHA_REJECTED',
  })
  @ApiServiceUnavailableResponse({
    description: 'Verification unavailable or RECAPTCHA_UNAVAILABLE',
  })
  async resendRegistration(
    @Body() { email, browserKey, recaptchaToken }: ResendVerificationRequest,
    @Req() request: Request,
  ) {
    requireTeacherSessionOrigin(request);
    await this.verify('teacher_register', recaptchaToken, request);
    return this.teacherVerification.resend(email, browserKey);
  }

  @Post('register/verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOkResponse({
    description: 'Account activated. Sets the standard teacher renewal cookie.',
    schema: { example: sessionGrantExample },
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid, expired, or already used proof',
  })
  @ApiForbiddenResponse({ description: 'Origin not allowed' })
  @ApiServiceUnavailableResponse({ description: 'Verification unavailable' })
  async verifyRegistration(
    @Body() { token, browserKey }: VerifyRegistrationRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    requireTeacherSessionOrigin(request);
    const grant = await this.teacherVerification.verify(token, browserKey);
    setTeacherSessionCookie(response, grant);
    return grant.response;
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
