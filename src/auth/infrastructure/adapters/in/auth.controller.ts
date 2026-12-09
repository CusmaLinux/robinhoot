import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Controller,
  Post,
  Body,
  HttpCode,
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
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Public()
  async register(@Body() input: RegisterInput): Promise<RegisterOutput> {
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
  @ApiBadRequestResponse({ description: 'Invalid or unknown request fields' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  @ApiForbiddenResponse({
    description: 'Browser session Origin is missing or disallowed',
  })
  async login(
    @Body() input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginOutput> {
    if (input.rememberMe !== undefined) requireTeacherSessionOrigin(request);
    const result = await this.loginService.execute(input);
    if ('refreshToken' in result) {
      setTeacherSessionCookie(response, result);
      return result.response;
    }
    return result;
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
