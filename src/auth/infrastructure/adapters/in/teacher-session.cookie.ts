import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { corsOptions } from '../../../../cors.config';
import type { TeacherSessionGrant } from '../../../application/ports/in/login.use-case';

export const TEACHER_REFRESH_COOKIE = '__Host-robinhoot-refresh';
const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  partitioned: true,
  path: '/',
} satisfies CookieOptions;

export function hasTeacherSessionOrigin(origin?: string): boolean {
  return origin !== undefined && corsOptions().origin.includes(origin);
}

export function requireTeacherSessionOrigin(request: Request): void {
  if (!hasTeacherSessionOrigin(request.get('Origin')))
    throw new ForbiddenException('Origin not allowed');
}

export function teacherRefreshToken(request: Request): string | undefined {
  const prefix = `${TEACHER_REFRESH_COOKIE}=`;
  const matches = request.headers.cookie
    ?.split(';')
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(prefix));
  return matches?.length === 1 ? matches[0].slice(prefix.length) : undefined;
}

export function setTeacherSessionCookie(
  response: Response,
  grant: TeacherSessionGrant,
): void {
  const { rememberMe, absoluteExpiresAt } = grant.response.session;
  response.cookie(TEACHER_REFRESH_COOKIE, grant.refreshToken, {
    ...cookieOptions,
    ...(rememberMe ? { expires: new Date(absoluteExpiresAt) } : {}),
  });
}

export function clearTeacherSessionCookie(response: Response): void {
  response.clearCookie(TEACHER_REFRESH_COOKIE, cookieOptions);
}
