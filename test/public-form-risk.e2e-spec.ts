import { TeacherSessionService } from '../src/auth/application/services/teacher-session.service';
import { TEACHER_REFRESH_COOKIE } from '../src/auth/infrastructure/adapters/in/teacher-session.cookie';
import { PUBLIC_FORM_VERIFIER } from '../src/public-form-risk/application/verify-public-form';
import type { PublicFormVerifier } from '../src/public-form-risk/application/verify-public-form';
import { LobbyGateway } from '../src/room/infrastructure/adapters/in/lobby.gateway';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { Admission } from '../src/room/application/ports/in/lobby.use-case';
import type { Socket } from 'socket.io-client';
import { connectSocket } from './helpers/socket-client';
import { ROOM_STORE_PORT } from '../src/room/application/ports/out/room-store.port';
import type { RoomStorePort } from '../src/room/application/ports/out/room-store.port';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { LOGIN_USE_CASE_PORT } from '../src/auth/application/ports/in/login.use-case';
import { REGISTER_USE_CASE_PORT } from '../src/auth/application/ports/in/register.use-case';
import { KYSELY_TOKEN } from '../src/database/database.provider';

type AdmissionAck =
  | { ok: true; data: Admission }
  | { ok: false; error: { code: string; message: string } };

function admission(ack: AdmissionAck) {
  if (!ack.ok) throw new Error(ack.error.code);
  return ack.data;
}

function admissionAck(
  client: Socket,
  event: 'lobby.join' | 'session.restore',
  input: object,
) {
  return client
    .timeout(2_500)
    .emitWithAck(event, input) as Promise<AdmissionAck>;
}

function requestEvent(init?: RequestInit) {
  if (typeof init?.body !== 'string')
    throw new Error('Missing assessment request');
  const request = JSON.parse(init.body) as {
    event: { token: string; expectedAction: string };
  };
  return request.event;
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Deferred promise was not initialized');
  };
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

describe('public-form risk at the API boundary', () => {
  let app: INestApplication<Server>;
  let server: Server;
  let provider: jest.SpyInstance<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >;
  const clients: Socket[] = [];
  const mockRefreshToken = 'local-test-refresh-token';
  const sessionGrant = {
    response: {
      accessToken: 'session',
      accessExpiresIn: 900,
      session: {
        rememberMe: false,
        absoluteExpiresAt: '2026-12-10T22:00:00.000Z',
      },
    },
    refreshToken: mockRefreshToken,
  };
  const renew = jest.fn().mockResolvedValue(sessionGrant);
  const login = jest.fn().mockResolvedValue({ accessToken: 'session' });
  const register = jest
    .fn()
    .mockResolvedValue({ id: 'account', email: 'teacher@example.org' });
  const origin = 'http://localhost:5173';
  const credentials = {
    email: 'teacher@example.org',
    password: 'example-password',
  };
  const previousMode = process.env.RECAPTCHA_MODE;
  const previousProject = process.env.RECAPTCHA_PROJECT_ID;
  const previousSiteKey = process.env.RECAPTCHA_SITE_KEY;
  const previousApiKey = process.env.RECAPTCHA_API_KEY;

  beforeAll(async () => {
    Object.assign(process.env, {
      RECAPTCHA_MODE: 'enforce',
      RECAPTCHA_PROJECT_ID: 'robinhoot-test',
      RECAPTCHA_SITE_KEY: 'test-site-key',
      RECAPTCHA_API_KEY: 'test-assessment-key',
    });
    provider = jest.spyOn(globalThis, 'fetch');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KYSELY_TOKEN)
      .useValue({})
      .overrideProvider(TeacherSessionService)
      .useValue({ renew })
      .overrideProvider(LOGIN_USE_CASE_PORT)
      .useValue({ execute: login })
      .overrideProvider(REGISTER_USE_CASE_PORT)
      .useValue({ execute: register })
      .compile();
    app = module.createNestApplication<INestApplication<Server>>();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
    for (const [key, value] of Object.entries({
      RECAPTCHA_MODE: previousMode,
      RECAPTCHA_PROJECT_ID: previousProject,
      RECAPTCHA_SITE_KEY: previousSiteKey,
      RECAPTCHA_API_KEY: previousApiKey,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  afterEach(() => {
    for (const client of clients.splice(0)) client.disconnect();
    provider.mockReset();
    login.mockClear();
    register.mockClear();
  });

  async function connect() {
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing loopback port');
    return connectSocket(`http://127.0.0.1:${address.port}`, clients, {
      transports: ['websocket'],
      extraHeaders: { Origin: origin },
    });
  }

  function assessTokens() {
    const used = new Set<string>();
    provider.mockImplementation((_url, options) => {
      const event = requestEvent(options);
      if (event.token === 'quota')
        return Promise.resolve(new Response(null, { status: 429 }));
      if (
        used.has(event.token) ||
        event.token === 'invalid' ||
        event.token === 'expired'
      )
        return Promise.resolve(
          Response.json({
            tokenProperties: {
              valid: false,
              invalidReason: event.token === 'expired' ? 'EXPIRED' : 'DUPE',
            },
          }),
        );
      used.add(event.token);
      return Promise.resolve(
        Response.json({
          tokenProperties: {
            valid: true,
            action:
              event.token === 'wrong-action'
                ? 'different_action'
                : event.expectedAction,
            hostname:
              event.token === 'wrong-host' ? 'other.example' : 'localhost',
            createTime: new Date(Date.now() - 1_000).toISOString(),
          },
          riskAnalysis: { score: event.token === 'low-score' ? 0.3 : 0.9 },
        }),
      );
    });
  }

  it('returns a recoverable error before creating a teacher session without a token', async () => {
    const response = await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send(credentials)
      .expect(400);
    expect(response.body).toEqual({
      code: 'RECAPTCHA_REQUIRED',
      message:
        'No se pudo iniciar la verificación de seguridad. Vuelve a intentarlo.',
    });
    expect(login).not.toHaveBeenCalled();
  });

  it('verifies login and registration using their own actions and strips the token from use-case inputs', async () => {
    assessTokens();
    await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send({ ...credentials, recaptchaToken: 'login-token' })
      .expect(200);
    await request(server)
      .post('/auth/register')
      .set('Origin', origin)
      .send({ ...credentials, recaptchaToken: 'register-token' })
      .expect(201);
    expect(login).toHaveBeenCalledWith(credentials);
    expect(register).toHaveBeenCalledWith(credentials);
    expect(
      provider.mock.calls.map(([, init]) => requestEvent(init).expectedAction),
    ).toEqual(['teacher_login', 'teacher_register']);
  });

  it('verifies interactive browser sign-in and preserves the Remember me cookie', async () => {
    assessTokens();
    login.mockResolvedValueOnce(sessionGrant);
    const response = await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send({
        ...credentials,
        rememberMe: false,
        recaptchaToken: 'browser-login',
      })
      .expect(200);
    expect(response.body).toEqual(sessionGrant.response);
    expect(response.headers['set-cookie']?.[0]).toContain(
      `${TEACHER_REFRESH_COOKIE}=${mockRefreshToken}`,
    );
    expect(login).toHaveBeenCalledWith({ ...credentials, rememberMe: false });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('renews an existing browser session without requiring a fresh reCAPTCHA token', async () => {
    await request(server)
      .post('/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', `${TEACHER_REFRESH_COOKIE}=${mockRefreshToken}`)
      .expect(200);
    expect(renew).toHaveBeenCalledWith(mockRefreshToken);
    expect(provider).not.toHaveBeenCalled();
  });

  it('rejects reuse of a login token before a second credential check', async () => {
    assessTokens();
    const payload = { ...credentials, recaptchaToken: 'one-use' };
    await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send(payload)
      .expect(200);
    const duplicate = await request(server)
      .post('/auth/login')
      .set('Origin', origin)
      .send(payload)
      .expect(403);
    expect(duplicate.body).toMatchObject({ code: 'RECAPTCHA_REJECTED' });
    expect(login).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['invalid', 403, 'RECAPTCHA_REJECTED'],
    ['expired', 403, 'RECAPTCHA_REJECTED'],
    ['wrong-action', 403, 'RECAPTCHA_REJECTED'],
    ['wrong-host', 403, 'RECAPTCHA_REJECTED'],
    ['low-score', 403, 'RECAPTCHA_REJECTED'],
    ['quota', 503, 'RECAPTCHA_UNAVAILABLE'],
    [false, 400, 'RECAPTCHA_REQUIRED'],
  ])(
    'rejects the %s case before registering',
    async (recaptchaToken, status, code) => {
      assessTokens();
      const response = await request(server)
        .post('/auth/register')
        .set('Origin', origin)
        .send({ ...credentials, recaptchaToken })
        .expect(status);
      expect(response.body).toMatchObject({ code });
      expect(register).not.toHaveBeenCalled();
    },
  );

  it('requires an allowed request origin before spending quota', async () => {
    const response = await request(server)
      .post('/auth/login')
      .set('Origin', 'https://other.example')
      .send({ ...credentials, recaptchaToken: 'opaque' })
      .expect(403);
    expect(response.body).toMatchObject({ code: 'RECAPTCHA_REJECTED' });
    expect(provider).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });

  async function roomFixture() {
    const rooms = app.get<RoomStorePort>(ROOM_STORE_PORT);
    const ownerId = randomUUID();
    const quizId = randomUUID();
    return rooms.create({ ownerId, quizId, requestId: randomUUID() }, () =>
      Promise.resolve({
        version: 1,
        sourceQuizId: quizId,
        title: 'Test quiz',
        questions: [],
      }),
    );
  }

  it('rejects missing and reused join tokens and recovers the existing receipt with a fresh token', async () => {
    assessTokens();
    const room = await roomFixture();
    const client = await connect();
    const payload = { pin: room.pin, nickname: 'Ana', requestId: randomUUID() };
    const emit = (input: object) => admissionAck(client, 'lobby.join', input);
    const missing = await emit(payload);
    expect(missing).toMatchObject({
      ok: false,
      error: { code: 'RECAPTCHA_REQUIRED' },
    });
    const first = await emit({ ...payload, recaptchaToken: 'join-first' });
    expect(first).toMatchObject({ ok: true, data: { roomId: room.roomId } });
    const reused = await emit({ ...payload, recaptchaToken: 'join-first' });
    expect(reused).toMatchObject({
      ok: false,
      error: { code: 'RECAPTCHA_REJECTED' },
    });
    const retry = await emit({ ...payload, recaptchaToken: 'join-retry' });
    expect(retry).toEqual(first);
  });

  it('admits a full classroom concurrently and restores a credential without an assessment', async () => {
    assessTokens();
    const room = await roomFixture();
    const guests = await Promise.all(
      Array.from({ length: 30 }, () => connect()),
    );
    const receipts = await Promise.all(
      guests.map((guest, index) =>
        admissionAck(guest, 'lobby.join', {
          pin: room.pin,
          nickname: `Guest ${index + 1}`,
          requestId: randomUUID(),
          recaptchaToken: `assessment-${index}`,
        }),
      ),
    );
    for (const result of receipts) expect(result).toMatchObject({ ok: true });
    expect(
      new Set(receipts.map((result) => admission(result).playerId)).size,
    ).toBe(30);
    const extra = await connect();
    const full = await admissionAck(extra, 'lobby.join', {
      pin: room.pin,
      nickname: 'Extra',
      requestId: randomUUID(),
      recaptchaToken: 'extra',
    });
    expect(full).toMatchObject({ ok: false, error: { code: 'ROOM_FULL' } });

    const first = admission(receipts[0]);
    const replacement = await connect();
    const restored = await admissionAck(replacement, 'session.restore', {
      roomId: room.roomId,
      credential: first.credential,
    });
    expect(restored).toMatchObject({
      ok: true,
      data: { playerId: first.playerId },
    });
    expect(admission(restored).state.roster).toHaveLength(30);
    expect(provider).toHaveBeenCalledTimes(31);
  });

  it('leaves room state unchanged if the socket disconnects during assessment', async () => {
    const room = await roomFixture();
    const client = await connect();
    const pending = deferred<Response>();
    const started = deferred<void>();
    provider.mockImplementationOnce(() => {
      started.resolve();
      return pending.promise;
    });
    const gateway = app.get(LobbyGateway);
    const serverSocket = gateway['server'].sockets.sockets.get(client.id ?? '');
    if (!serverSocket) throw new Error('Missing test socket');
    const disconnected = new Promise<void>((resolve) =>
      serverSocket.once('disconnect', () => resolve()),
    );
    const verifier = app.get<PublicFormVerifier>(PUBLIC_FORM_VERIFIER);
    const verify = jest.spyOn(verifier, 'verify');
    client.emit('lobby.join', {
      pin: room.pin,
      nickname: 'First attempt',
      requestId: randomUUID(),
      recaptchaToken: 'pending',
    });
    await started.promise;
    client.disconnect();
    await disconnected;
    pending.resolve(
      Response.json({
        tokenProperties: {
          valid: true,
          action: 'room_join',
          hostname: 'localhost',
          createTime: new Date().toISOString(),
        },
        riskAnalysis: { score: 0.9 },
      }),
    );
    // The gateway already awaits this assessment, so its synchronous mutation
    // would run before this continuation.
    await verify.mock.results[0].value;
    verify.mockRestore();
    expect(
      app.get<RoomStorePort>(ROOM_STORE_PORT).findById(room.roomId)?.guests,
    ).toEqual([]);
  });

  it('resolves concurrent attempts on one socket without allocating a second guest', async () => {
    assessTokens();
    const room = await roomFixture();
    const client = await connect();
    const replies = await Promise.all(
      ['first', 'second'].map((id) =>
        admissionAck(client, 'lobby.join', {
          pin: room.pin,
          nickname: id,
          requestId: randomUUID(),
          recaptchaToken: id,
        }),
      ),
    );
    expect(replies.filter((reply) => reply.ok)).toHaveLength(1);
    expect(replies.find((reply) => !reply.ok)).toMatchObject({
      ok: false,
      error: { code: 'SESSION_ALREADY_BOUND' },
    });
    expect(
      app.get<RoomStorePort>(ROOM_STORE_PORT).findById(room.roomId)?.guests,
    ).toHaveLength(1);
  });

  it('throttles an exhausted connection before sending an assessment', async () => {
    assessTokens();
    const room = await roomFixture();
    const client = await connect();
    const payload = { pin: room.pin, nickname: 'Ana', requestId: randomUUID() };
    for (let attempt = 0; attempt < 10; attempt++) {
      const result = await admissionAck(client, 'lobby.join', payload);
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'RECAPTCHA_REQUIRED' },
      });
    }
    const throttled = await admissionAck(client, 'lobby.join', {
      ...payload,
      recaptchaToken: 'valid',
    });
    expect(throttled).toMatchObject({
      ok: false,
      error: { code: 'ADMISSION_THROTTLED' },
    });
    expect(provider).not.toHaveBeenCalled();
  });
});
