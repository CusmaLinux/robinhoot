import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
import {
  summarize,
  verifyBroadcasts,
  answerCohort,
} from './classroom-workload.mjs';

export async function classroomScenario(roomCount, api, results, options = {}) {
  const started = performance.now();
  let before;
  const clientBefore = process.cpuUsage();
  const sockets = [];
  const samples = [];
  const contexts = [];
  let admissionsStarted;
  let admissionWaitMs = 0;
  async function http(
    path,
    token,
    body,
    method = body ? 'POST' : 'GET',
    status = 200,
  ) {
    const response = await fetch(api.base + path, {
      method,
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, status, `HTTP ${method} ${path}`);
    return response.json();
  }
  async function connect(ctx, token) {
    const socket = io(api.base, {
      autoConnect: false,
      forceNew: true,
      reconnection: false,
      timeout: 10000,
      transports: ['websocket'],
      auth: token ? { token } : {},
      extraHeaders: options.headers,
    });
    sockets.push(socket);
    for (const event of [
      'lobby.roster',
      'question.opened',
      'question.revealed',
      'game.finished',
      'lobby.closed',
    ]) {
      socket.on(event, (state) => {
        // Validate every observed broadcast at the end; never throw inside a callback.
        ctx.events.push({
          event,
          playerIndex: ctx.players.findIndex((p) => p?.socket === socket),
          state,
        });
      });
    }
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', () =>
        reject(new Error('Workload connection failed')),
      );
      socket.connect();
    });
    return socket;
  }
  async function ack(socket, event, payload, expected = 'accepted') {
    const start = performance.now();
    let result;
    try {
      result = await socket.timeout(5000).emitWithAck(event, payload);
    } catch {
      samples.push({
        event,
        outcome: 'timeout-or-disconnect',
        ms: performance.now() - start,
      });
      throw new Error(`Missing acknowledgement: ${event}`);
    }
    samples.push({
      event,
      outcome: result.ok ? 'accepted' : result.error.code,
      ms: performance.now() - start,
    });
    assert.equal(
      result.ok ? 'accepted' : result.error.code,
      expected,
      `Unexpected ${event} outcome`,
    );
    return result.data;
  }
  async function sync(ctx, socket = ctx.host) {
    return ack(socket, 'state.sync', { roomId: ctx.room.roomId });
  }
  async function awaitPhase(ctx, phase) {
    for (let i = 0; i < 150; i++) {
      const state = await sync(ctx);
      if (state.phase === phase) return state;
      await delay(options.pollMs ?? 100);
    }
    throw new Error(`Missing phase ${phase}`);
  }
  async function prepareRoom(r) {
    const ctx = { players: [], events: [], prefix: `Room${r}` };
    contexts.push(ctx);
    const credentials = {
      email: `classroom-${randomUUID()}@example.invalid`,
      password: `Aa1!${randomBytes(24).toString('hex')}`,
    };
    await http('/auth/register', undefined, credentials, 'POST', 201);
    const fixture = { email: credentials.email };
    options.onFixture?.(fixture);
    ctx.token = (await http('/auth/login', undefined, credentials)).accessToken;
    const draft = await http(
      '/quizzes',
      ctx.token,
      { title: `${ctx.prefix} synthetic workload` },
      'POST',
      201,
    );
    fixture.quizId = draft.id;
    options.onFixture?.(fixture);
    ctx.questions = ['multiple-choice', 'true-false'].map((type, q) => {
      const options = Array.from({ length: q ? 2 : 4 }, (_, i) => ({
        id: q ? `00000000-0000-4000-8000-00000000000${i + 1}` : randomUUID(),
        text: q ? ['True', 'False'][i] : `Option${i}`,
      }));
      return {
        id: randomUUID(),
        type,
        prompt: `${ctx.prefix} question${q}`,
        options,
        correctOptionIds: [options[0].id],
        durationSeconds: 10,
        ...(q
          ? {
              imageUrl: 'https://example.invalid/classroom.png',
              imageDescription: 'Unfetched synthetic metadata',
            }
          : {}),
      };
    });
    ctx.quiz = await http(
      `/quizzes/${draft.id}`,
      ctx.token,
      { title: draft.title, questions: ctx.questions },
      'PUT',
    );
    assert.equal(ctx.quiz.hostable, true);
    ctx.room = await http(
      '/rooms',
      ctx.token,
      { quizId: draft.id, requestId: randomUUID() },
      'POST',
      201,
    );
    fixture.roomId = ctx.room.roomId;
    options.onFixture?.(fixture);
    ctx.host = await connect(ctx, ctx.token);
    await ack(ctx.host, 'host.bind', { roomId: ctx.room.roomId });
    // Keep source admission protection intact: at most 60 per rolling minute.
    if (!options.beforeAdmission && r === 2) {
      const probe = await connect(ctx);
      await ack(
        probe,
        'lobby.join',
        {
          pin: ctx.room.pin,
          nickname: 'ThrottleProbe',
          requestId: randomUUID(),
        },
        'ADMISSION_THROTTLED',
      );
      probe.disconnect();
      admissionWaitMs = Math.max(
        0,
        60100 - (performance.now() - admissionsStarted),
      );
      await delay(admissionWaitMs);
    }
    if (options.beforeAdmission)
      admissionWaitMs += await options.beforeAdmission();
    admissionsStarted ??= performance.now();
    await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        const socket = await connect(ctx);
        const nickname = `${ctx.prefix}Player${String(i).padStart(2, '0')}`;
        const joined = await ack(socket, 'lobby.join', {
          pin: ctx.room.pin,
          nickname,
          requestId: randomUUID(),
        });
        ctx.players[i] = {
          socket,
          nickname,
          playerId: joined.playerId,
          credential: joined.credential,
          answers: [],
        };
      }),
    );
    const state = await sync(ctx);
    assert.equal(state.roster.length, 30);
    assert.deepEqual(
      new Set(state.roster.map((p) => p.playerId)),
      new Set(ctx.players.map((p) => p.playerId)),
    );
  }
  async function playRound(q) {
    await Promise.all(
      contexts.map(async (ctx) => {
        const state = await sync(ctx);
        ctx.opened = await ack(ctx.host, q ? 'host.next' : 'host.start', {
          roomId: ctx.room.roomId,
          commandId: randomUUID(),
          expectedRevision: state.revision,
        });
        assert.equal(ctx.opened.deadline - ctx.opened.openedAt, 10000);
        assert.equal(ctx.opened.questionId, ctx.questions[q].id);
        assert.equal(ctx.opened.question.options.length, q ? 2 : 4);
        assert.equal(ctx.opened.correctOptionIds, undefined);
      }),
    );
    if (roomCount > 1) {
      await Promise.all(
        contexts.map(async (ctx, r) => {
          const foreign = contexts[(r + 1) % roomCount];
          await ack(
            ctx.players[0].socket,
            'state.sync',
            { roomId: foreign.room.roomId },
            'FORBIDDEN',
          );
          await ack(
            ctx.players[0].socket,
            'answer.submit',
            {
              roomId: foreign.room.roomId,
              questionId: foreign.opened.questionId,
              optionId: foreign.questions[q].options[0].id,
              submissionId: randomUUID(),
            },
            'FORBIDDEN',
          );
        }),
      );
    }
    // First round: all 30 answer (20 correct). Second: 10 correct/incorrect/missing.
    await Promise.all(
      contexts.flatMap((ctx) =>
        ctx.players.map(async (p, i) => {
          const cohort = answerCohort(q, i);
          if (cohort === 2) return;
          const answer = {
            roomId: ctx.room.roomId,
            questionId: ctx.opened.questionId,
            optionId: ctx.questions[q].options[cohort === 0 ? 0 : 1].id,
            submissionId: randomUUID(),
          };
          const receipt = await ack(p.socket, 'answer.submit', answer);
          assert.equal(receipt.accepted, true);
          assert.ok(receipt.acceptedAt < ctx.opened.deadline);
          p.answers[q] = { answer, receipt };
        }),
      ),
    );
    await Promise.all(
      contexts.map(async (ctx) => {
        const p = ctx.players.find((p) => p.answers[q]);
        assert.deepEqual(
          await ack(p.socket, 'answer.submit', p.answers[q].answer),
          p.answers[q].receipt,
        );
        await ack(
          p.socket,
          'answer.submit',
          { ...p.answers[q].answer, submissionId: randomUUID() },
          'ALREADY_ANSWERED',
        );
        const state = await sync(ctx);
        assert.equal(state.phase, 'question_open');
        assert.equal(state.deadline, ctx.opened.deadline);
      }),
    );
    await Promise.all(
      contexts.map(async (ctx) => {
        const revealed = await awaitPhase(ctx, 'question_reveal');
        assert.deepEqual(
          revealed.correctOptionIds,
          ctx.questions[q].correctOptionIds,
        );
        const missing = ctx.players.find((p) => !p.answers[q]);
        if (missing)
          await ack(
            missing.socket,
            'answer.submit',
            {
              roomId: ctx.room.roomId,
              questionId: ctx.opened.questionId,
              optionId: ctx.questions[q].options[0].id,
              submissionId: randomUUID(),
            },
            'LATE_ANSWER',
          );
        await Promise.all(
          ctx.players.map(async (p) => {
            const state = await sync(ctx, p.socket);
            const expected = p.answers.reduce(
              (sum, a, index) =>
                sum +
                (a?.answer.optionId === ctx.questions[index].correctOptionIds[0]
                  ? 1000
                  : 0),
              0,
            );
            assert.equal(state.score, expected);
            assert.deepEqual(
              state.acceptedAnswer,
              p.answers[q]?.receipt ?? null,
            );
            if (p.answers[q])
              assert.deepEqual(
                await ack(p.socket, 'answer.submit', p.answers[q].answer),
                p.answers[q].receipt,
              );
          }),
        );
      }),
    );
  }
  async function restoreClients(ctx) {
    const player = ctx.players[0];
    const before = await sync(ctx, player.socket);
    player.socket.disconnect();
    // Observe the server-side disconnect rather than relying on a sleep.
    let offline = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      const state = await sync(ctx);
      offline = state.roster.some(
        (p) => p.playerId === player.playerId && !p.connected,
      );
      if (offline) break;
      await delay(20);
    }
    assert.equal(offline, true);
    ctx.host.disconnect();
    player.socket = await connect(ctx);
    const restored = await ack(player.socket, 'session.restore', {
      roomId: ctx.room.roomId,
      credential: player.credential,
    });
    assert.equal(restored.playerId, player.playerId);
    assert.equal(restored.state.roster.length, 30);
    assert.equal(
      restored.state.roster.find((p) => p.playerId === player.playerId)
        .nickname,
      player.nickname,
    );
    assert.equal(restored.state.phase, 'question_reveal');
    assert.equal(restored.state.deadline, before.deadline);
    assert.equal(restored.state.score, 1000);
    assert.ok(restored.state.revision > before.revision);
    assert.deepEqual(restored.state.acceptedAnswer, player.answers[0].receipt);
    assert.deepEqual(
      await ack(player.socket, 'answer.submit', player.answers[0].answer),
      player.answers[0].receipt,
    );
    ctx.host = await connect(ctx, ctx.token);
    const host = await ack(ctx.host, 'host.bind', { roomId: ctx.room.roomId });
    assert.equal(host.phase, 'question_reveal');
    assert.equal(host.deadline, before.deadline);
    assert.equal(host.revision, restored.state.revision);
    assert.equal(host.acceptedAnswer, undefined);
  }
  try {
    before = await api.resources();
    for (let r = 0; r < roomCount; r++) await prepareRoom(r);
    const peakConnectedSockets = sockets.filter((s) => s.connected).length;
    assert.equal(peakConnectedSockets, roomCount * 31);
    await playRound(0);
    let restoration;
    if (options.restoreClients) {
      await Promise.all(contexts.map(restoreClients));
      restoration = { restoredGuests: roomCount, restoredHosts: roomCount };
    }
    await playRound(1);
    await Promise.all(
      contexts.map(async (ctx) => {
        const state = await sync(ctx);
        const command = {
          roomId: ctx.room.roomId,
          commandId: randomUUID(),
          expectedRevision: state.revision,
        };
        const finished = await ack(ctx.host, 'host.finish', command);
        assert.deepEqual(
          (await ack(ctx.host, 'host.finish', command)).report,
          finished.report,
        );
        const report = await http(`/reports/${ctx.room.roomId}`, ctx.token);
        assert.deepEqual(report, finished.report);
        assert.deepEqual(await http('/reports', ctx.token), [report]);
        assert.equal(report.version, 2);
        assert.equal(report.quiz.sourceQuizId, ctx.quiz.id);
        assert.deepEqual(report.quiz.questions, ctx.questions);
        const standings = ctx.players
          .map((p, i) => ({
            playerId: p.playerId,
            nickname: p.nickname,
            total: [1000, 0, 2000][Math.floor(i / 10)],
            rank: [11, 21, 1][Math.floor(i / 10)],
          }))
          .sort(
            (a, b) => b.total - a.total || a.nickname.localeCompare(b.nickname),
          );
        assert.deepEqual(report.standings, standings);
        assert.deepEqual(
          report.questions,
          ctx.questions.map((question, q) => ({
            questionId: question.id,
            eligible: 30,
            correct: q ? 10 : 20,
            incorrect: 10,
            missing: q ? 10 : 0,
            accuracy: ((q ? 10 : 20) / 30) * 100,
          })),
        );
        for (const other of contexts.filter((c) => c !== ctx))
          await http(
            `/reports/${ctx.room.roomId}`,
            other.token,
            undefined,
            'GET',
            404,
          );
        await Promise.all(
          ctx.players.map(async (p) => {
            assert.deepEqual((await sync(ctx, p.socket)).report, report);
          }),
        );
      }),
    );
    contexts.forEach(verifyBroadcasts);
    const after = await api.resources();
    const clientCpu = process.cpuUsage(clientBefore);
    const latency = summarize(samples);
    return {
      roomCount,
      playersPerRoom: 30,
      peakConnectedSockets,
      admissionWaitMs,
      elapsedMs: performance.now() - started,
      outcome: 'pass',
      reports: roomCount,
      ...restoration,
      latency,
      provisionalTargetMet: Object.values(latency).every(
        (group) => group.p95Ms <= 500,
      ),
      resources: {
        backendMeasured: before !== null,
        apiCpuMs:
          before === null
            ? null
            : (after.userCPUTime +
                after.systemCPUTime -
                before.userCPUTime -
                before.systemCPUTime) /
              1000,
        apiPeakRssKiB: after?.maxRSS ?? null,
        clientCpuMs: (clientCpu.user + clientCpu.system) / 1000,
        clientPeakRssKiB: process.resourceUsage().maxRSS,
        method:
          options.resourceMethod ??
          'Node resourceUsage: kernel lifetime high-water RSS includes startup; CPU from readiness through final verification; client shares host; excludes PostgreSQL',
      },
      observedBroadcasts: contexts.reduce(
        (sum, ctx) => sum + ctx.events.length,
        0,
      ),
      checks: [
        '30-player rosters',
        'mixed 10-second questions',
        '30 concurrent first-round submissions/room; 20 second-round submissions',
        'exact 2000/1000/0 totals and ranks 1/11/21',
        'private receipts and accepted retries',
        'ALREADY_ANSWERED and LATE_ANSWER',
        ...(roomCount > 1
          ? ['cross-room sync/answer forbidden; foreign report reads 404']
          : []),
        'all observed broadcasts room-local',
        'owned exact SQL reports and history',
      ],
    };
  } catch (error) {
    results.scenarios.push({
      roomCount,
      outcome: 'fail',
      elapsedMs: performance.now() - started,
      latency: summarize(samples),
    });
    throw error;
  } finally {
    sockets.forEach((socket) => socket.disconnect());
    await api.stop();
  }
}
