import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { JWT_SERVICE_PORT } from '../ports/out/jwt.service.port';
import type { JwtServicePort } from '../ports/out/jwt.service.port';
import { TEACHER_SESSION_REPOSITORY_PORT } from '../ports/out/teacher-session.repository.port';
import type { TeacherSessionRepositoryPort } from '../ports/out/teacher-session.repository.port';
import { ACCESS_TOKEN_SECONDS } from '../../domain/teacher-session';
import type {
  TeacherSession,
  TeacherSessionAccount,
} from '../../domain/teacher-session';
import type { UserEntity } from '../../domain/entities/user.entity';
import type { TeacherSessionGrant } from '../ports/in/login.use-case';

function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function requireRefreshHash(token?: string): string {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new UnauthorizedException('Unauthorized');
  return hashRefreshToken(token);
}

@Injectable()
export class TeacherSessionService {
  constructor(
    @Inject(TEACHER_SESSION_REPOSITORY_PORT)
    private readonly sessions: TeacherSessionRepositoryPort,
    @Inject(JWT_SERVICE_PORT) private readonly jwt: JwtServicePort,
  ) {}

  async start(
    user: UserEntity,
    rememberMe: boolean,
  ): Promise<TeacherSessionGrant> {
    return this.issue(async (credentials) => ({
      ...(await this.sessions.create({
        ...credentials,
        userId: user.id,
        tokenVersion: user.tokenVersion,
        rememberMe,
      })),
      email: user.email,
      roles: user.roles,
    }));
  }

  async issue(
    persist: (credentials: {
      id: string;
      refreshHash: string;
    }) => Promise<(TeacherSession & TeacherSessionAccount) | undefined>,
  ): Promise<TeacherSessionGrant> {
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await persist({
      id: randomUUID(),
      refreshHash: hashRefreshToken(refreshToken),
    });
    if (!session) throw new UnauthorizedException('Unauthorized');
    return this.grant(session, session, refreshToken);
  }

  async renew(token?: string): Promise<TeacherSessionGrant> {
    const refreshHash = requireRefreshHash(token);
    const nextToken = randomBytes(32).toString('base64url');
    const session = await this.sessions.rotate(
      refreshHash,
      hashRefreshToken(nextToken),
    );
    if (!session) throw new UnauthorizedException('Unauthorized');
    return this.grant(session, session, nextToken);
  }

  async logout(token?: string): Promise<{ success: true }> {
    if (!(await this.sessions.revokeAccount(requireRefreshHash(token))))
      throw new UnauthorizedException('Unauthorized');
    return { success: true };
  }

  private grant(
    session: TeacherSession,
    account: TeacherSessionAccount,
    refreshToken: string,
  ): TeacherSessionGrant {
    return {
      response: {
        accessToken: this.jwt.sign({
          sub: session.userId,
          email: account.email,
          roles: account.roles,
          tokenVersion: session.tokenVersion,
          sessionId: session.id,
        }),
        accessExpiresIn: ACCESS_TOKEN_SECONDS,
        session: {
          rememberMe: session.rememberMe,
          absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
        },
      },
      refreshToken,
    };
  }
}
