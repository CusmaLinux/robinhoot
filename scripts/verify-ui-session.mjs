// Opt-in synthetic HTTP/Socket.IO rehearsal. Never reads existing credentials.
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { open } from 'node:fs/promises';
import { io } from 'socket.io-client';

function configuration(env) {
  const api = new URL(env.API_ORIGIN);
  const ui = new URL(env.UI_ORIGIN);
  const loopback = ['127.0.0.1', 'localhost'].includes(api.hostname);
  if (
    api.origin !== env.API_ORIGIN ||
    api.username ||
    api.password ||
    !(api.protocol === 'https:' || (loopback && api.protocol === 'http:')) ||
    ui.origin !== env.UI_ORIGIN ||
    ui.username ||
    ui.password ||
    !['http:', 'https:'].includes(ui.protocol)
  )
    throw new Error('Exact API/UI origins required; remote API requires HTTPS');
  if (env.SYNTHETIC_DATA_TARGET !== api.origin)
    throw new Error('Explicit synthetic-data target required');
  if (!/^[a-f0-9]{40}$/.test(env.EXPECTED_REVISION ?? ''))
    throw new Error('Expected release revision required');
  return { api: api.origin, ui: ui.origin, revision: env.EXPECTED_REVISION };
}

async function rehearse(config, result) {
  const sockets = [];
  const pending = new AbortController();
  let activeRoom;
  let host;
  let token;
  const headers = { Origin: config.ui, 'Content-Type': 'application/json' };
  async function http(
    path,
    { body, method = 'GET', status = 200, authenticated = false } = {},
  ) {
    const response = await fetch(config.api + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        ...headers,
        ...(authenticated ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    assert.equal(response.status, status);
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      config.ui,
    );
    assert.equal(
      response.headers.get('access-control-allow-credentials'),
      'true',
    );
    return response.json();
  }
  async function connect(transports, auth = {}, origin = config.ui) {
    const socket = io(config.api, {
      autoConnect: false,
      reconnection: false,
      timeout: 15000,
      transports,
      auth,
      extraHeaders: origin === null ? {} : { Origin: origin },
    });
    sockets.push(socket);
    const connected = new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    socket.connect();
    await connected;
    if (
      transports.length === 2 &&
      socket.io.engine.transport.name !== 'websocket'
    ) {
      await once(socket.io.engine, 'upgrade', {
        signal: AbortSignal.timeout(15000),
      });
    }
    assert.equal(socket.io.engine.transport.name, transports.at(-1));
    return socket;
  }
  const rawAck = (socket, event, input) =>
    socket.timeout(15000).emitWithAck(event, input);
  async function ack(socket, event, input) {
    const response = await rawAck(socket, event, input);
    assert.equal(response.ok, true);
    return response.data;
  }
  function broadcast(socket, event) {
    const promise = once(socket, event, {
      signal: AbortSignal.any([pending.signal, AbortSignal.timeout(15000)]),
    }).then(([data]) => data);
    // A failed command can leave an event pending until final cleanup.
    void promise.catch(() => {});
    return promise;
  }
  async function cancel() {
    if (!activeRoom || !host?.connected) return;
    const closed = await ack(host, 'host.cancel', {
      roomId: activeRoom.roomId,
      commandId: randomUUID(),
    });
    assert.equal(closed.phase, 'closed');
    activeRoom = undefined;
  }
  try {
    result.stage = 'readiness';
    const health = await http('/health/ready');
    assert.equal(health.revision, config.revision);
    result.revision = health.revision;
    result.stage = 'authentication';
    await http('/rooms', { method: 'POST', body: {}, status: 401 });
    const account = {
      email: `origin-${randomUUID()}@example.invalid`,
      password: `Origin!${randomUUID()}Aa1`,
    };
    await http('/auth/register', {
      method: 'POST',
      body: account,
      status: 201,
    });
    token = (await http('/auth/login', { method: 'POST', body: account }))
      .accessToken;
    assert.equal(typeof token, 'string');
    result.stage = 'owned-quiz';
    const draft = await http('/quizzes', {
      method: 'POST',
      body: { title: 'Synthetic origin verification' },
      authenticated: true,
      status: 201,
    });
    const options = ['First', 'Second', 'Third', 'Fourth'].map((text) => ({
      id: randomUUID(),
      text,
    }));
    const question = {
      id: randomUUID(),
      type: 'multiple-choice',
      prompt: 'Choose the first option',
      options,
      correctOptionIds: [options[0].id],
      durationSeconds: 20,
    };
    const quiz = await http(`/quizzes/${draft.id}`, {
      method: 'PUT',
      body: { title: draft.title, questions: [question] },
      authenticated: true,
    });
    assert.equal(quiz.hostable, true);
    result.created = { accounts: 1, quizzes: 1, rooms: 0, reports: 0 };
    for (const [transport, transports] of [
      ['polling', ['polling']],
      ['websocket', ['websocket']],
      ['polling-upgrade', ['polling', 'websocket']],
    ]) {
      result.stage = transport;
      activeRoom = await http('/rooms', {
        method: 'POST',
        body: { quizId: quiz.id, requestId: randomUUID() },
        authenticated: true,
        status: 201,
      });
      result.created.rooms++;
      assert.equal(activeRoom.phase, 'lobby');
      const roomId = activeRoom.roomId;
      // Allowed and absent Origin transport connections confer no host identity.
      for (const origin of [config.ui, null]) {
        const anonymous = await connect(transports, {}, origin);
        const denied = await rawAck(anonymous, 'host.bind', { roomId });
        assert.equal(denied.ok, false);
        assert.equal(denied.error.code, 'UNAUTHORIZED');
        const unbound = await rawAck(anonymous, 'state.sync', { roomId });
        assert.equal(unbound.ok, false);
        assert.equal(unbound.error.code, 'FORBIDDEN');
        anonymous.disconnect();
      }
      host = await connect(transports, { token });
      const guest = await connect(transports);
      assert.equal((await ack(host, 'host.bind', { roomId })).phase, 'lobby');
      const rosterEvent = broadcast(host, 'lobby.roster');
      const joined = await ack(guest, 'lobby.join', {
        pin: activeRoom.pin,
        nickname: 'OriginPlayer',
        requestId: randomUUID(),
      });
      const roster = await rosterEvent;
      assert.equal(roster.roomId, roomId);
      assert.equal(roster.phase, 'lobby');
      assert.equal(roster.roster[0].playerId, joined.playerId);
      assert.ok(!JSON.stringify(roster).includes(joined.credential));
      const current = await ack(host, 'state.sync', { roomId });
      const openedEvent = broadcast(guest, 'question.opened');
      const opened = await ack(host, 'host.start', {
        roomId,
        commandId: randomUUID(),
        expectedRevision: current.revision,
      });
      const received = await openedEvent;
      assert.equal(opened.phase, 'question_open');
      assert.equal(opened.questionId, question.id);
      assert.equal(opened.timeUnit, 'milliseconds');
      assert.equal(opened.deadline - opened.openedAt, 20000);
      assert.ok(opened.revision > current.revision);
      assert.deepEqual(
        opened.question.options,
        options.map((option, index) => ({
          ...option,
          label: ['A', 'B', 'C', 'D'][index],
        })),
      );
      assert.equal('correctOptionIds' in opened, false);
      assert.equal('correctOptionIds' in opened.question, false);
      assert.deepEqual(received, { ...opened, serverNow: received.serverNow });
      assert.equal(typeof received.serverNow, 'number');
      const answer = {
        roomId,
        questionId: question.id,
        submissionId: randomUUID(),
        optionId: options[0].id,
      };
      const receipt = await ack(guest, 'answer.submit', answer);
      assert.deepEqual(receipt, {
        ...answer,
        accepted: true,
        acceptedAt: receipt.acceptedAt,
        revision: receipt.revision,
      });
      assert.equal(typeof receipt.acceptedAt, 'number');
      assert.ok(receipt.revision >= opened.revision);
      const returning = await connect(transports);
      const restored = await ack(returning, 'session.restore', {
        roomId,
        credential: joined.credential,
      });
      assert.equal(restored.playerId, joined.playerId);
      assert.equal(restored.state.phase, 'question_open');
      assert.deepEqual(restored.state.acceptedAnswer, receipt);
      assert.deepEqual(await ack(returning, 'answer.submit', answer), receipt);
      await cancel();
      for (const socket of sockets) socket.disconnect();
      result.flows.push({ transport, pass: true });
    }
    result.stage = 'complete';
    result.pass = true;
  } finally {
    try {
      await cancel();
    } catch {
      result.roomCancellationFailed = true;
    }
    pending.abort();
    for (const socket of sockets) socket.disconnect();
  }
}

async function main() {
  let file;
  let config;
  try {
    config = configuration(process.env);
    // Refuse an existing evidence path BEFORE any requests or synthetic writes.
    if (process.argv[2]) file = await open(process.argv[2], 'wx', 0o600);
  } catch {
    process.stderr.write(
      'Explicit synthetic-data target required; check exact origins, expected revision and unused output path.\n',
    );
    process.exitCode = 1;
    return;
  }
  const result = {
    checkedAt: new Date().toISOString(),
    apiOrigin: config.api,
    uiOrigin: config.ui,
    scope:
      'Synthetic Node HTTP/Socket.IO with explicit Origin; no browser or capacity claim',
    pass: false,
    flows: [],
  };
  try {
    await rehearse(config, result);
  } catch {
    // Never serialize errors: assertion/transport errors may contain credentials.
    process.exitCode = 1;
  }
  const output = JSON.stringify(result, null, 2) + '\n';
  try {
    if (file) await file.writeFile(output);
    else process.stdout.write(output);
  } finally {
    await file?.close();
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await main();
