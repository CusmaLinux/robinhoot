import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { apiProcessUrl } from './api-process.mjs';

export async function startApi(databaseUrl, jwtSecret) {
  const child = fork(apiProcessUrl, [], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      JWT_SECRET: jwtSecret,
      NODE_ENV: 'development',
      CORS_ORIGIN: 'http://localhost:5173',
    },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  const timeout = setTimeout(() => child.kill('SIGTERM'), 45000);
  try {
    const [message] = await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(() => {
        throw new Error('Isolated API exited before readiness');
      }),
    ]);
    if (!message.port) throw new Error('Isolated API failed to initialize');
    return {
      base: `http://127.0.0.1:${message.port}`,
      async resources() {
        const message = once(child, 'message', {
          signal: AbortSignal.timeout(5000),
        });
        child.send({ type: 'resources' });
        const [reply] = await message;
        if (!reply.resources) throw new Error('Missing API resource sample');
        return reply.resources;
      },
      async stop() {
        const exited = once(child, 'exit');
        child.kill('SIGTERM');
        const kill = setTimeout(() => child.kill('SIGKILL'), 10000);
        try {
          await exited;
        } finally {
          clearTimeout(kill);
        }
      },
    };
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function http(
  base,
  path,
  { token, body, method = 'GET', status = 200 } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(
    response.status,
    status,
    `Unexpected HTTP status on ${method} ${path}`,
  );
  return response.json();
}

async function login(base, credentials) {
  return (
    await http(base, '/auth/login', { method: 'POST', body: credentials })
  ).accessToken;
}

async function connect(base, token) {
  const socket = io(base, {
    autoConnect: false,
    reconnection: false,
    timeout: 10000,
    auth: token ? { token } : {},
    extraHeaders: { Origin: 'http://localhost:5173' },
  });
  const connected = new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', () => {
      socket.disconnect();
      reject(new Error('Socket.IO connect failed'));
    });
  });
  socket.connect();
  return connected;
}

async function ack(socket, event, body) {
  const result = await socket.timeout(20000).emitWithAck(event, body);
  assert.equal(result.ok, true, `Socket command failed: ${event}`);
  return result.data;
}

async function authorQuiz(base, token) {
  const draft = await http(base, '/quizzes', {
    token,
    method: 'POST',
    body: { title: 'Synthetic recovery quiz' },
    status: 201,
  });
  const choices = Array.from({ length: 4 }, (_, index) => ({
    id: randomUUID(),
    text: `Choice ${index + 1}`,
  }));
  const truth = [
    { id: '00000000-0000-4000-8000-000000000001', text: 'True' },
    { id: '00000000-0000-4000-8000-000000000002', text: 'False' },
  ];
  const questions = [
    {
      id: randomUUID(),
      type: 'multiple-choice',
      prompt: 'Choose the first option',
      options: choices,
      correctOptionIds: [choices[0].id],
      durationSeconds: 10,
    },
    {
      id: randomUUID(),
      type: 'true-false',
      prompt: 'This is a synthetic recovery test',
      options: truth,
      correctOptionIds: [truth[0].id],
      durationSeconds: 10,
      imageUrl: 'https://example.invalid/synthetic-recovery.png',
      imageDescription: 'Synthetic metadata; no image is fetched',
    },
  ];
  const quiz = await http(base, `/quizzes/${draft.id}`, {
    token,
    method: 'PUT',
    body: { title: draft.title, questions },
  });
  assert.equal(quiz.hostable, true);
  return quiz;
}

async function playQuestions(host, guest, room, questions) {
  for (let index = 0; index < questions.length; index++) {
    const current = await ack(host, 'state.sync', { roomId: room.roomId });
    const opened = await ack(host, index === 0 ? 'host.start' : 'host.next', {
      roomId: room.roomId,
      commandId: randomUUID(),
      expectedRevision: current.revision,
    });
    await ack(guest, 'answer.submit', {
      roomId: room.roomId,
      questionId: opened.questionId,
      optionId: questions[index].correctOptionIds[0],
      submissionId: randomUUID(),
    });
    const revealed = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Expected real question reveal')),
        20000,
      );
      host.once('question.revealed', (state) => {
        clearTimeout(timer);
        resolve(state);
      });
    });
    assert.equal(revealed.phase, 'question_reveal');
  }
}

export async function createFixture(base) {
  const credentials = {
    email: `recovery-${randomUUID()}@example.invalid`,
    password: `Recovery!${randomUUID()}aA1`,
  };
  const foreign = {
    ...credentials,
    email: `foreign-${randomUUID()}@example.invalid`,
  };
  for (const body of [credentials, foreign])
    await http(base, '/auth/register', { method: 'POST', body, status: 201 });
  const token = await login(base, credentials);
  const quiz = await authorQuiz(base, token);
  const questions = quiz.questions;
  const room = await http(base, '/rooms', {
    token,
    method: 'POST',
    body: { quizId: quiz.id, requestId: randomUUID() },
    status: 201,
  });
  const sockets = [];
  try {
    const host = await connect(base, token);
    sockets.push(host);
    await ack(host, 'host.bind', { roomId: room.roomId });
    const guest = await connect(base);
    sockets.push(guest);
    await ack(guest, 'lobby.join', {
      pin: room.pin,
      nickname: 'RecoveryPlayer',
      requestId: randomUUID(),
    });
    await playQuestions(host, guest, room, questions);
    const state = await ack(host, 'state.sync', { roomId: room.roomId });
    const finished = await ack(host, 'host.finish', {
      roomId: room.roomId,
      commandId: randomUUID(),
      expectedRevision: state.revision,
    });
    assert.equal(finished.phase, 'finished');
    const report = await http(base, `/reports/${room.roomId}`, { token });
    assert.deepEqual(report, finished.report);
    assert.equal(report.version, 2);
    assert.equal(report.standings[0].nickname, 'RecoveryPlayer');
    assert.equal(report.standings[0].total, 2000);
    assert.ok(
      report.questions.every(
        (question) => question.correct === 1 && question.missing === 0,
      ),
    );
    return { credentials, foreign, quiz, report };
  } finally {
    for (const socket of sockets) socket.disconnect();
  }
}

export async function verifyFixture(base, fixture) {
  const token = await login(base, fixture.credentials);
  assert.deepEqual(
    await http(base, `/quizzes/${fixture.quiz.id}`, { token }),
    fixture.quiz,
  );
  assert.deepEqual(
    await http(base, `/reports/${fixture.report.id}`, { token }),
    fixture.report,
  );
  const history = await http(base, '/reports', { token });
  assert.deepEqual(history, [fixture.report]);
  const foreignToken = await login(base, fixture.foreign);
  await http(base, `/quizzes/${fixture.quiz.id}`, {
    token: foreignToken,
    status: 404,
  });
  await http(base, `/reports/${fixture.report.id}`, {
    token: foreignToken,
    status: 404,
  });
  assert.deepEqual(await http(base, '/reports', { token: foreignToken }), []);
}
