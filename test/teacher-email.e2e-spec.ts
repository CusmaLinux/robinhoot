import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { hash } from 'bcrypt';
import type { INestApplication } from '@nestjs/common';
import { sql, type Kysely } from 'kysely';
import request from 'supertest';
import type { Database } from '../src/database/database.types';
import type { TeacherVerificationMailPort } from '../src/auth/application/ports/out/teacher-verification.port';
import { createTestApp, destroyTestApp } from './helpers/setup-test-app';

const origin = 'http://localhost:5173';
const password = 'TestingPassword123!';
const browserKey = randomBytes(32).toString('base64url');

describe('Teacher email verification', () => {
  let app: INestApplication;
  let db: Kysely<Database>;
  let server: Server;
  let failNextDelivery = false;
  const previousOrigin = process.env.CORS_ORIGIN;
  const messages: { email: string; token: string }[] = [];
  const mail: TeacherVerificationMailPort = {
    send(email, token) {
      if (failNextDelivery) {
        failNextDelivery = false;
        return Promise.reject(new Error('Synthetic SMTP failure'));
      }
      messages.push({ email, token });
      return Promise.resolve();
    },
  };
  const email = 'teacher@example.edu.co';
  const existing = 'existing@example.edu.co';
  const recoveryEmail = 'recovery@example.edu.co';
  const exception = 'teacher-exception@example.com';
  const addresses = [email, existing, recoveryEmail, exception];
  const env = {
    CORS_ORIGIN: origin,
    TEACHER_REGISTRATION_MODE: 'verification',
    TEACHER_EMAIL_DOMAIN: 'example.edu.co',
    TEACHER_EMAIL_ALLOWLIST: [email, existing, recoveryEmail].join(','),
    TEACHER_EMAIL_EXCEPTIONS: exception,
    TEACHER_VERIFICATION_UI_URL: `${origin}/verify-teacher`,
    TEACHER_SMTP_APP_PASSWORD: 'synthetic',
  };

  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test'))
      throw new Error('Dedicated test database required');
    const previous = { ...process.env };
    Object.assign(process.env, env);
    try {
      ({ app, db } = await createTestApp({
        validation: true,
        maxConnections: 4,
        teacherVerificationMail: mail,
      }));
    } finally {
      // The Origin check reads the environment on each request.
      for (const name of Object.keys(env)) {
        if (name === 'CORS_ORIGIN') continue;
        if (previous[name] === undefined) delete process.env[name];
        else process.env[name] = previous[name];
      }
    }

    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer() as Server;
    await db
      .deleteFrom('pending_teacher_registrations')
      .where('email', 'in', addresses)
      .execute();
    await db.deleteFrom('users').where('email', 'in', addresses).execute();
    await db
      .insertInto('users')
      .values({
        id: randomUUID(),
        email: existing,
        password_hash: await hash(password, 4),
        token_version: 1,
        roles: sql`'["user"]'::jsonb`,
      })
      .execute();
  });

  afterAll(async () => {
    if (previousOrigin === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = previousOrigin;
    if (!app) return;
    try {
      await db
        .deleteFrom('pending_teacher_registrations')
        .where('email', 'in', addresses)
        .execute();
      await db.deleteFrom('users').where('email', 'in', addresses).execute();
    } finally {
      await destroyTestApp(app, db);
    }
  });

  const post = (path: string, body: object, uiOrigin = origin) =>
    request(server)
      .post('/auth/register' + path)
      .set('Origin', uiOrigin)
      .send(body);

  it('keeps eligibility private and reserves only exact approved addresses', async () => {
    for (const address of [
      'other@example.edu.co',
      'teacher@sub.example.edu.co',
      existing,
    ]) {
      const response = await post('', {
        email: address,
        password,
        browserKey,
      }).expect(202);
      expect(response.body).toEqual({ status: 'accepted' });
    }
    expect(messages).toEqual([]);
    await request(server)
      .post('/auth/login')
      .send({ email: existing, password })
      .expect(200);
  });

  it('keeps pending teachers out, resends within budget, and exchanges proof once', async () => {
    await post('', { email: email.toUpperCase(), password, browserKey }).expect(
      202,
    );
    expect(messages).toHaveLength(1);
    const first = messages[0].token;
    await request(server)
      .post('/auth/login')
      .send({ email, password })
      .expect(401);

    await post(
      '/verify',
      { token: first, browserKey },
      'https://wrong.example',
    ).expect(403);
    await post('/verify', {
      token: first,
      browserKey: randomBytes(32).toString('base64url'),
    }).expect(401);
    await post('/resend', { email, browserKey }).expect(202);
    expect(messages).toHaveLength(1);

    await db
      .updateTable('pending_teacher_registrations')
      .set({ token_expires_at: new Date(0), next_send_at: new Date(0) })
      .where('email', '=', email)
      .execute();
    await post('/verify', { token: first, browserKey }).expect(401);
    await post('/resend', { email, browserKey }).expect(202);
    expect(messages).toHaveLength(2);
    await post('/verify', { token: first, browserKey }).expect(401);

    const token = messages[1].token;
    const results = await Promise.all([
      post('/verify', { token, browserKey }),
      post('/verify', { token, browserKey }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
    const grant = results.find((result) => result.status === 200);
    expect(grant?.body).toMatchObject({
      accessExpiresIn: 900,
      session: { rememberMe: false },
    });
    const cookies: unknown = grant?.headers['set-cookie'];
    if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
      throw new Error('Missing teacher session cookie');
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain('__Host-robinhoot-refresh=');
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('Secure');
    expect(cookies[0]).toContain('Partitioned');
    await request(server)
      .post('/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', cookies[0].split(';')[0])
      .expect(200);
    expect(grant?.headers['cache-control']).toBe('no-store');
    await request(server)
      .post('/auth/login')
      .send({ email: email.toUpperCase(), password })
      .expect(200);
  });
  it('uses the same response for failed delivery and recovers within the send budget', async () => {
    failNextDelivery = true;
    const sent = () =>
      messages.filter((message) => message.email === recoveryEmail);
    const body = { email: recoveryEmail, browserKey };

    const response = await post('', { ...body, password }).expect(202);
    expect(response.body).toEqual({ status: 'accepted' });
    expect(sent()).toHaveLength(0);
    await request(server)
      .post('/auth/login')
      .send({ email: recoveryEmail, password })
      .expect(401);

    // Advance to the final available send without waiting for the cooldown.
    await db
      .updateTable('pending_teacher_registrations')
      .set({ next_send_at: new Date(0), send_count: 4 })
      .where('email', '=', recoveryEmail)
      .execute();

    await post('/resend', {
      ...body,
      browserKey: randomBytes(32).toString('base64url'),
    }).expect(202);
    expect(sent()).toHaveLength(0);
    await Promise.all([
      post('/resend', body).expect(202),
      post('/resend', body).expect(202),
    ]);
    expect(sent()).toHaveLength(1);

    await db
      .updateTable('pending_teacher_registrations')
      .set({ next_send_at: new Date(0) })
      .where('email', '=', recoveryEmail)
      .execute();
    await post('/resend', body).expect(202);
    await post('', { ...body, password }).expect(202);
    expect(sent()).toHaveLength(1);
    await post('/verify', { token: sent()[0].token, browserKey }).expect(200);
  });
  it('requires mailbox verification for exact external address exceptions', async () => {
    const pending = { password, browserKey };
    await post('', { ...pending, email: 'other-teacher@example.com' }).expect(
      202,
    );
    expect(
      messages.some((message) => message.email === 'other-teacher@example.com'),
    ).toBe(false);

    await post('', { ...pending, email: exception.toUpperCase() }).expect(202);
    await request(server)
      .post('/auth/login')
      .send({ email: exception, password })
      .expect(401);
    const verification = messages.find(
      (message) => message.email === exception,
    );
    if (!verification)
      throw new Error('Missing verification message for the exception');
    await post('/verify', { token: verification.token, browserKey }).expect(
      200,
    );
    await request(server)
      .post('/auth/login')
      .send({ email: exception, password })
      .expect(200);
  });
});
