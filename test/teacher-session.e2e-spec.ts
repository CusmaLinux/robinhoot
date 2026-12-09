import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Kysely } from 'kysely';
import request, { type Response } from 'supertest';
import { corsOptions } from '../src/cors.config';
import type { Database } from '../src/database/database.types';
import { createTestApp, destroyTestApp } from './helpers/setup-test-app';

type Grant = {
  accessToken: string;
  accessExpiresIn: number;
  session: { rememberMe: boolean; absoluteExpiresAt: string };
};

function setCookie(response: Response): string {
  const cookies: unknown = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Missing Set-Cookie header');
  expect(cookies).toHaveLength(1);
  return cookies[0];
}

function cookie(response: Response): string {
  return setCookie(response).split(';', 1)[0];
}

describe('Teacher browser sessions', () => {
  let app: INestApplication;
  let db: Kysely<Database>;
  let server: Server;
  let origin: string;
  let userId: string;
  let credentials: { email: string; password: string };

  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test'))
      throw new Error('Dedicated test database required');
    const cors = corsOptions();
    origin = cors.origin[0];
    ({ app, db } = await createTestApp({
      validation: true,
      cors,
      maxConnections: 3,
    }));
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    credentials = {
      email: `session-${randomUUID()}@example.com`,
      password: 'TestPassword123!',
    };
    const response = await request(server)
      .post('/auth/register')
      .send(credentials)
      .expect(201);
    userId = (response.body as { id: string }).id;
  });

  afterEach(async () => {
    if (!db || !userId) return;
    await db.deleteFrom('quizzes').where('owner_id', '=', userId).execute();
    await db.deleteFrom('users').where('id', '=', userId).execute();
  });

  afterAll(async () => {
    if (app) await destroyTestApp(app, db);
  });

  function login(rememberMe: boolean) {
    return request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send({ ...credentials, rememberMe })
      .expect(200);
  }

  function refresh(sessionCookie: string) {
    return request(server)
      .post('/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', sessionCookie);
  }

  function listQuizzes(accessToken: string) {
    return request(server)
      .get('/quizzes')
      .set('Authorization', `Bearer ${accessToken}`);
  }

  it.each([false, true])(
    'renews an active %s Remember me session after access expiry',
    async (rememberMe) => {
      const first = await login(rememberMe);
      const grant = first.body as Grant;
      const jwt = app.get(JwtService);
      const claims = jwt.decode<{ iat: number; exp: number }>(
        grant.accessToken,
      );
      const { iat, exp, ...payload } = claims;
      expect(exp - iat).toBe(900);
      expect(grant.accessExpiresIn).toBe(900);
      expect(grant.session.rememberMe).toBe(rememberMe);
      const absoluteSeconds =
        Date.parse(grant.session.absoluteExpiresAt) / 1000 - iat;
      const expectedSeconds = rememberMe ? 30 * 86400 : 12 * 3600;
      expect(Math.abs(absoluteSeconds - expectedSeconds)).toBeLessThan(5);
      expect(first.headers['cache-control']).toBe('no-store');
      expect(first.headers['access-control-allow-origin']).toBe(origin);
      expect(first.headers['access-control-allow-credentials']).toBe('true');
      expect(first.body).not.toHaveProperty('refreshToken');
      expect(setCookie(first)).toMatch(
        /^__Host-robinhoot-refresh=.*; Path=\/.*; HttpOnly; Secure; Partitioned; SameSite=None$/,
      );
      expect(/; Expires=/.test(setCookie(first))).toBe(rememberMe);

      const expiredAccess = jwt.sign({ ...payload, iat: iat - 901 });
      await listQuizzes(expiredAccess).expect(401);
      await db
        .updateTable('teacher_sessions')
        .set({ idle_expires_at: new Date(Date.now() + 30_000) })
        .where('user_id', '=', userId)
        .execute();
      await listQuizzes(grant.accessToken).expect(200);
      const row = await db
        .selectFrom('teacher_sessions')
        .select('idle_expires_at')
        .where('user_id', '=', userId)
        .executeTakeFirstOrThrow();
      const idleSeconds =
        row.idle_expires_at.getTime() / 1000 - Date.now() / 1000;
      expect(
        Math.abs(idleSeconds - (rememberMe ? 7 * 86400 : 3600)),
      ).toBeLessThan(5);

      const renewed = await refresh(cookie(first)).expect(200);
      expect(cookie(renewed)).not.toBe(cookie(first));
      expect(/; Expires=/.test(setCookie(renewed))).toBe(rememberMe);
      expect(renewed.body).toMatchObject({ session: grant.session });
      await listQuizzes((renewed.body as Grant).accessToken).expect(200);
      await listQuizzes(cookie(renewed).split('=')[1]).expect(401);
      const replay = await refresh(cookie(first)).expect(401);
      expect(replay.headers['set-cookie']).toBeUndefined();
    },
  );

  it.each(['idle_expires_at', 'absolute_expires_at'] as const)(
    'rejects renewal and unexpired access after %s in both modes',
    async (deadline) => {
      for (const rememberMe of [false, true]) {
        const response = await login(rememberMe);
        await db
          .updateTable('teacher_sessions')
          .set({ [deadline]: new Date(0) })
          .where('user_id', '=', userId)
          .execute();
        await refresh(cookie(response)).expect(401);
        await listQuizzes((response.body as Grant).accessToken).expect(401);
      }
    },
  );

  it('commits one concurrent rotation and keeps the winning cookie usable', async () => {
    const original = cookie(await login(true));
    const results = await Promise.all([refresh(original), refresh(original)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
    const winner = results.find((result) => result.status === 200)!;
    const loser = results.find((result) => result.status === 401)!;
    expect(loser.headers['set-cookie']).toBeUndefined();
    await refresh(cookie(winner)).expect(200);
  });

  it('revokes all account sessions even when bearer logout overlaps refresh', async () => {
    const first = await login(false);
    const other = await login(true);
    const [logout, renewal] = await Promise.all([
      request(server)
        .post('/auth/logout')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${(first.body as Grant).accessToken}`)
        .expect(200),
      refresh(cookie(other)),
    ]);
    expect(cookie(logout)).toBe('__Host-robinhoot-refresh=');
    expect(setCookie(logout)).toContain('Partitioned');
    expect([200, 401]).toContain(renewal.status);
    if (renewal.status === 200) {
      await listQuizzes((renewal.body as Grant).accessToken).expect(401);
      await refresh(cookie(renewal)).expect(401);
    }
    await refresh(cookie(first)).expect(401);
    await refresh(cookie(other)).expect(401);
    await listQuizzes((other.body as Grant).accessToken).expect(401);
    await login(false);
  });

  it('supports cookie logout without an access token and enforces Origin', async () => {
    const first = await login(true);
    const sessionCookie = cookie(first);
    for (const path of ['/auth/refresh', '/auth/session/logout']) {
      await request(server).post(path).set('Cookie', sessionCookie).expect(403);
      await request(server)
        .post(path)
        .set('Origin', 'https://disallowed.example')
        .set('Cookie', sessionCookie)
        .expect(403);
    }
    await request(server)
      .post('/auth/login')
      .send({ ...credentials, rememberMe: false })
      .expect(403);
    await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send({ ...credentials, rememberMe: null })
      .expect(400);
    await refresh('').expect(401);
    const logout = await request(server)
      .post('/auth/session/logout')
      .set('Origin', origin)
      .set('Cookie', sessionCookie)
      .expect(200);
    expect(cookie(logout)).toBe('__Host-robinhoot-refresh=');
    await refresh(sessionCookie).expect(401);
    await listQuizzes((first.body as Grant).accessToken).expect(401);
  });
});
