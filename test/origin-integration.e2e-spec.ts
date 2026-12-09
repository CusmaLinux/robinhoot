import type { Admission } from '../src/room/application/ports/in/lobby.use-case';
import type { LobbyState } from '../src/room/domain/lobby';
import type {
  AnswerReceipt,
  QuestionState,
} from '../src/room/domain/live-question';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Kysely } from 'kysely';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import request from 'supertest';
import type { Socket } from 'socket.io-client';
import { connectSocket } from './helpers/socket-client';
import { corsOptions } from '../src/cors.config';
import type { Database } from '../src/database/database.types';
import type { TestPool } from './helpers/test-pool';

const UI = 'https://robinhoot-ui.pages.dev';
type Helpers = typeof import('./helpers/setup-test-app');

function restoreEnvironment(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe('Separate UI HTTP and live integration', () => {
  let app: INestApplication;
  let db: Kysely<Database>;
  let pool: TestPool;
  let helpers: Helpers;
  let server: Server;
  let url: string;
  const clients: Socket[] = [];
  const originalOrigin = process.env.CORS_ORIGIN;
  const originalRevision = process.env.RELEASE_SHA;

  beforeAll(async () => {
    if (!process.env.DB_NAME?.endsWith('_test'))
      throw new Error('Dedicated test database required');
    process.env.CORS_ORIGIN = UI;
    process.env.RELEASE_SHA = 'a'.repeat(40);
    // Load the real gateway after selecting the test deployment configuration.
    const helpersPath = './helpers/setup-test-app';
    helpers = (await import(helpersPath)) as Helpers;
    ({ app, db, pool } = await helpers.createTestApp({
      validation: true,
      cors: corsOptions(),
    }));
    await app.listen(0, '127.0.0.1');
    server = app.getHttpServer() as Server;
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing TCP address');
    url = `http://127.0.0.1:${address.port}`;
    await helpers.beginTransaction(pool);
  });
  afterAll(async () => {
    clients.forEach((client) => client.disconnect());
    if (pool) await helpers.rollbackTransaction(pool);
    if (app) await helpers.destroyTestApp(app, db);
    restoreEnvironment('RELEASE_SHA', originalRevision);
    restoreEnvironment('CORS_ORIGIN', originalOrigin);
  });

  async function connect(
    auth = {},
    origin: string | null = UI,
    transports = ['polling', 'websocket'],
  ) {
    return connectSocket(url, clients, {
      auth,
      transports,
      timeout: 2000,
      extraHeaders: origin === null ? {} : { Origin: origin },
    });
  }
  async function ack<T = LobbyState>(
    client: Socket,
    event: string,
    payload: unknown,
  ) {
    return client.timeout(2000).emitWithAck(event, payload) as Promise<{
      ok: boolean;
      data: T;
      error?: { code: string };
    }>;
  }

  it('runs the deployable synthetic-session verifier against the real API', async () => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['scripts/verify-ui-session.mjs'],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          API_ORIGIN: url,
          UI_ORIGIN: UI,
          EXPECTED_REVISION: process.env.RELEASE_SHA,
          SYNTHETIC_DATA_TARGET: url,
        },
        timeout: 45000,
      },
    );
    const evidence = JSON.parse(stdout) as {
      pass: boolean;
      flows: { transport: string; pass: boolean }[];
    };
    expect(evidence.pass).toBe(true);
    expect(evidence.flows).toEqual([
      { transport: 'polling', pass: true },
      { transport: 'websocket', pass: true },
      { transport: 'polling-upgrade', pass: true },
    ]);
    expect(stdout).not.toMatch(/accessToken|password|credential|Bearer/);
  }, 50000);

  it.each([
    UI,
    'https://example.invalid',
    'https://preview.robinhoot-ui.pages.dev',
    'null',
  ])('limits REST preflight response access for %s', async (origin) => {
    const response = await request(server)
      .options('/auth/login')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      origin === UI ? UI : undefined,
    );
    expect(response.headers.vary).toContain('Origin');
    if (origin === UI) {
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['access-control-allow-methods']).toContain(
        'POST',
      );
      expect(response.headers['access-control-allow-headers']).toBe(
        'content-type,authorization',
      );
    }
  });

  it.each([UI, null])(
    'permits polling without granting identity for %s',
    async (origin) => {
      const response = await fetch(
        `${url}/socket.io/?EIO=4&transport=polling`,
        { headers: origin === null ? {} : { Origin: origin } },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('access-control-allow-origin')).toBe(origin);
      expect(await response.text()).toMatch(/^0\{/);
    },
  );
  it.each([
    'https://example.invalid',
    'https://preview.robinhoot-ui.pages.dev',
    'null',
  ])('rejects polling for %s', async (origin) => {
    const response = await fetch(`${url}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: origin },
    });
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    expect(await response.json()).toEqual({
      code: 4,
      message: 'Origin not allowed',
    });
  });

  it.each([['polling'], ['websocket']])(
    'rejects disallowed real Socket.IO clients using %s',
    async (transport) => {
      await expect(
        connect({}, 'https://example.invalid', [transport]),
      ).rejects.toThrow();
    },
  );

  it.each([UI, null])(
    'retains HTTP and live authorization for origin %s',
    async (origin) => {
      const http = request(server).post('/rooms').send({});
      if (origin) http.set('Origin', origin);
      const response = await http.expect(401);
      expect(response.headers['access-control-allow-origin']).toBe(
        origin ?? undefined,
      );
      const client = await connect({}, origin);
      expect(
        await ack(client, 'host.bind', { roomId: randomUUID() }),
      ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
      expect(
        await ack(client, 'state.sync', { roomId: randomUUID() }),
      ).toMatchObject({ ok: false, error: { code: 'SESSION_UNAVAILABLE' } });
    },
  );

  it.each([['polling'], ['websocket'], ['polling', 'websocket']])(
    'authenticates, creates, joins, answers and restores over %j',
    async (...transports) => {
      const credentials = {
        email: `origin-${randomUUID()}@example.com`,
        password: 'TestPassword123!',
      };
      const register = await request(server)
        .post('/auth/register')
        .set('Origin', UI)
        .send(credentials)
        .expect(201);
      expect(register.headers['access-control-allow-origin']).toBe(UI);
      const login = await request(server)
        .post('/auth/login')
        .set('Origin', UI)
        .send({ ...credentials, rememberMe: false })
        .expect(200);
      expect(login.headers['access-control-allow-origin']).toBe(UI);
      const token = (login.body as { accessToken: string }).accessToken;
      expect(token).toEqual(expect.any(String) as string);
      const draft = await request(server)
        .post('/quizzes')
        .set('Origin', UI)
        .auth(token, { type: 'bearer' })
        .send({})
        .expect(201);
      const quizId = (draft.body as { id: string }).id;
      const questionId = randomUUID();
      const options = ['First', 'Second', 'Third', 'Fourth'].map((text) => ({
        id: randomUUID(),
        text,
      }));
      await request(server)
        .put(`/quizzes/${quizId}`)
        .set('Origin', UI)
        .auth(token, { type: 'bearer' })
        .send({
          title: 'Origin contract',
          questions: [
            {
              id: questionId,
              type: 'multiple-choice',
              prompt: 'Choose one',
              options,
              correctOptionIds: [options[0].id],
              durationSeconds: 20,
            },
          ],
        })
        .expect(200);
      const creation = await request(server)
        .post('/rooms')
        .set('Origin', UI)
        .auth(token, { type: 'bearer' })
        .send({ quizId, requestId: randomUUID() })
        .expect(201);
      expect(creation.headers['access-control-allow-origin']).toBe(UI);
      const room = creation.body as { roomId: string; pin: string };
      let host = await connect({ token }, UI, transports);
      const guest = await connect({}, UI, transports);
      if (transports.length === 2) {
        for (const client of [host, guest]) {
          if (client.io.engine.transport.name !== 'websocket')
            await new Promise<void>((resolve, reject) => {
              const timeout = setTimeout(
                () => reject(new Error('Missing polling upgrade')),
                2000,
              );
              client.io.engine.once('upgrade', () => {
                clearTimeout(timeout);
                resolve();
              });
            });
          expect(client.io.engine.transport.name).toBe('websocket');
        }
      }
      expect(
        await ack(host, 'host.bind', { roomId: room.roomId }),
      ).toMatchObject({ ok: true, data: { phase: 'lobby' } });
      const roster = new Promise((resolve) =>
        host.once('lobby.roster', resolve),
      );
      const joined = await ack<Admission>(guest, 'lobby.join', {
        pin: room.pin,
        nickname: 'Alice',
        requestId: randomUUID(),
      });
      expect(joined).toMatchObject({
        ok: true,
        data: { roomId: room.roomId, credential: expect.any(String) as string },
      });
      expect(await roster).toMatchObject({
        roomId: room.roomId,
        phase: 'lobby',
        revision: expect.any(Number) as number,
      });
      const current = await ack(host, 'state.sync', { roomId: room.roomId });
      const broadcast = new Promise((resolve) =>
        guest.once('question.opened', resolve),
      );
      const started = await ack<QuestionState>(host, 'host.start', {
        roomId: room.roomId,
        commandId: randomUUID(),
        expectedRevision: current.data.revision,
      });
      expect(started).toMatchObject({
        ok: true,
        data: {
          phase: 'question_open',
          questionId,
          timeUnit: 'milliseconds',
          question: {
            options: options.map((option, index) => ({
              ...option,
              label: ['A', 'B', 'C', 'D'][index],
            })),
          },
        },
      });
      expect(started.data.deadline - started.data.openedAt).toBe(20000);
      expect(await broadcast).toEqual({
        ...started.data,
        serverNow: expect.any(Number) as number,
      });
      expect(started.data).not.toHaveProperty('correctOptionIds');
      const jwt = app.get(JwtService);
      const { exp, iat, ...claims } = jwt.decode<{ iat: number; exp: number }>(
        token,
      );
      const expiredHost = await connect(
        {
          token: jwt.sign({ ...claims, iat: iat - (exp - iat) - 1 }),
        },
        UI,
        transports,
      );
      expect(
        await ack(expiredHost, 'host.bind', { roomId: room.roomId }),
      ).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
      expiredHost.disconnect();
      await request(server)
        .post('/auth/refresh')
        .set('Origin', UI)
        .set('Cookie', `__Host-robinhoot-refresh=${joined.data.credential}`)
        .expect(401);
      const cookies: unknown = login.headers['set-cookie'];
      if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
        throw new Error('Missing renewal cookie');
      const renewal = await request(server)
        .post('/auth/refresh')
        .set('Origin', UI)
        .set('Cookie', cookies[0].split(';', 1)[0])
        .expect(200);
      const renewedHost = await connect(
        { token: (renewal.body as { accessToken: string }).accessToken },
        UI,
        transports,
      );
      expect(
        await ack(renewedHost, 'host.bind', { roomId: room.roomId }),
      ).toMatchObject({
        ok: true,
        data: {
          revision: started.data.revision,
          questionId,
          deadline: started.data.deadline,
        },
      });
      host.disconnect();
      host = renewedHost;
      const input = {
        roomId: room.roomId,
        questionId,
        submissionId: randomUUID(),
        optionId: options[0].id,
      };
      const accepted = await ack<AnswerReceipt>(guest, 'answer.submit', input);
      expect(accepted).toMatchObject({
        ok: true,
        data: {
          ...input,
          accepted: true,
          acceptedAt: expect.any(Number) as number,
          revision: expect.any(Number) as number,
        },
      });
      const restoredGuest = await connect({}, UI, transports);
      const restored = await ack<Admission>(restoredGuest, 'session.restore', {
        roomId: room.roomId,
        credential: joined.data.credential,
      });
      expect(restored).toMatchObject({
        ok: true,
        data: {
          playerId: joined.data.playerId,
          state: { phase: 'question_open', acceptedAnswer: accepted.data },
        },
      });
      expect(await ack(restoredGuest, 'answer.submit', input)).toEqual(
        accepted,
      );
      expect(
        await ack(host, 'host.cancel', {
          roomId: room.roomId,
          commandId: randomUUID(),
        }),
      ).toMatchObject({ ok: true });
      [host, guest, restoredGuest].forEach((client) => client.disconnect());
    },
  );
});
