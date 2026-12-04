import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { io } from 'socket.io-client';
import { startApi, createFixture, verifyFixture } from './recovery/api.mjs';

// Real compiled API processes and committed SQL data. Never read a .env file.
test(
  'restart loses live authority while owned quiz and report survive',
  { timeout: 90000 },
  async () => {
    assert.ok(!process.env.DATABASE_URL, 'URL targets are not supported');
    assert.ok(['127.0.0.1', 'localhost'].includes(process.env.DB_HOST));
    assert.match(process.env.DB_NAME ?? '', /^[a-zA-Z0-9_]+_test$/);
    for (const key of ['DB_PORT', 'DB_USER', 'DB_PASSWORD'])
      assert.ok(process.env[key], `${key} must be explicit`);
    const secret = randomBytes(48).toString('base64url');
    let api;
    const sockets = [];
    async function connect(token) {
      const socket = io(api.base, {
        autoConnect: false,
        reconnection: false,
        transports: ['websocket'],
        auth: token ? { token } : {},
      });
      sockets.push(socket);
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', () =>
          reject(new Error('Local socket connection failed')),
        );
        socket.connect();
      });
      return socket;
    }
    async function http(path, token, body) {
      const response = await fetch(api.base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10000),
      });
      assert.ok(response.ok, `HTTP failed: ${path}`);
      return response.json();
    }
    async function ack(socket, event, body) {
      return socket.timeout(5000).emitWithAck(event, body);
    }
    async function accepted(socket, event, body) {
      const result = await ack(socket, event, body);
      assert.equal(result.ok, true, `Expected acceptance: ${event}`);
      return result.data;
    }
    try {
      api = await startApi(undefined, secret);
      const fixture = await createFixture(api.base);
      const { accessToken } = await http(
        '/auth/login',
        undefined,
        fixture.credentials,
      );
      const room = await http('/rooms', accessToken, {
        quizId: fixture.quiz.id,
        requestId: randomUUID(),
      });
      const host = await connect(accessToken);
      await accepted(host, 'host.bind', { roomId: room.roomId });
      const guest = await connect();
      const admitted = await accepted(guest, 'lobby.join', {
        pin: room.pin,
        nickname: 'RestartPlayer',
        requestId: randomUUID(),
      });
      const question = await accepted(host, 'host.start', {
        roomId: room.roomId,
        commandId: randomUUID(),
        expectedRevision: admitted.state.revision,
      });
      const answer = {
        roomId: room.roomId,
        questionId: question.questionId,
        optionId: question.question.options[0].id,
        submissionId: randomUUID(),
      };
      await accepted(guest, 'answer.submit', answer);
      await api.stop();
      api = undefined;
      api = await startApi(undefined, secret);
      await verifyFixture(api.base, fixture);
      // Even the same valid account token has no process-local host authority.
      const returningGuest = await connect();
      const returningHost = await connect(accessToken);
      for (const actor of [returningGuest, returningHost]) {
        for (const [event, payload] of [
          [
            'session.restore',
            { roomId: room.roomId, credential: admitted.credential },
          ],
          ['state.sync', { roomId: room.roomId }],
          ['answer.submit', answer],
          ['answer.submit', { ...answer, submissionId: randomUUID() }],
        ]) {
          const result = await ack(actor, event, payload);
          assert.equal(result.ok, false, `Expected rejection: ${event}`);
          assert.deepEqual(Object.keys(result).sort(), ['error', 'ok']);
          assert.deepEqual(result.error, {
            code: 'SESSION_UNAVAILABLE',
            message: 'Live session is unavailable',
          });
        }
      }
      assert.equal(
        (await ack(returningHost, 'host.bind', { roomId: room.roomId })).error
          .code,
        'SESSION_UNAVAILABLE',
      );
      assert.equal((await http('/reports', accessToken)).length, 1);
      const fresh = await http('/rooms', accessToken, {
        quizId: fixture.quiz.id,
        requestId: randomUUID(),
      });
      assert.notEqual(fresh.roomId, room.roomId);
      assert.equal(
        (await ack(returningGuest, 'state.sync', { roomId: fresh.roomId }))
          .error.code,
        'FORBIDDEN',
      );
      const state = await accepted(returningHost, 'host.bind', {
        roomId: fresh.roomId,
      });
      assert.deepEqual(state.roster, []);
      await accepted(returningHost, 'host.cancel', {
        roomId: fresh.roomId,
        commandId: randomUUID(),
      });
    } finally {
      for (const socket of sockets) socket.disconnect();
      await api?.stop();
    }
  },
);
