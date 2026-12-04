import assert from 'node:assert/strict';

export function validateLocalDatabase(env) {
  assert.ok(!env.DATABASE_URL, 'Database URL targets are not supported');
  assert.ok(
    ['127.0.0.1', 'localhost'].includes(env.DB_HOST),
    'Loopback database required',
  );
  assert.match(env.DB_NAME ?? '', /^[a-zA-Z0-9_]+_test$/);
  for (const key of ['DB_PORT', 'DB_USER', 'DB_PASSWORD'])
    assert.ok(env[key], `${key} must be explicit`);
  assert.match(env.DB_PORT, /^\d+$/);
  assert.ok(Number(env.DB_PORT) > 0 && Number(env.DB_PORT) <= 65535);
}

export function summarize(samples) {
  const result = {};
  for (const event of new Set(samples.map((sample) => sample.event))) {
    const group = samples.filter((sample) => sample.event === event);
    const times = group.map((sample) => sample.ms).sort((a, b) => a - b);
    const outcomes = {};
    for (const sample of group)
      outcomes[sample.outcome] = (outcomes[sample.outcome] ?? 0) + 1;
    result[event] = {
      count: times.length,
      p95Ms: times[Math.ceil(times.length * 0.95) - 1],
      maxMs: times.at(-1),
      outcomes,
    };
  }
  return result;
}

export function answerCohort(question, player) {
  const group = Math.floor(player / 10);
  if (question === 0) return group === 1 ? 1 : 0;
  return (group + 1) % 3;
}

function verifyProjection(ctx, { event, state }) {
  assert.equal(state.roomId, ctx.room.roomId, `Foreign ${event} broadcast`);
  assert.ok(
    (state.roster ?? []).every((p) => p.nickname.startsWith(ctx.prefix)),
  );
  if (state.questionId)
    assert.ok(ctx.questions.some((q) => q.id === state.questionId));
  if (event === 'question.opened')
    assert.equal(state.correctOptionIds, undefined);
  assert.notEqual(event, 'lobby.closed');
}

function verifyReceipt(ctx, { event, playerIndex, state }) {
  if (event !== 'question.revealed' || playerIndex < 0) return;
  const q = ctx.questions.findIndex((q) => q.id === state.questionId);
  const receipt = ctx.players[playerIndex].answers[q];
  assert.deepEqual(state.acceptedAnswer, receipt ? receipt.receipt : null);
}

export function verifyBroadcasts(ctx) {
  for (const message of ctx.events) {
    verifyProjection(ctx, message);
    verifyReceipt(ctx, message);
  }
  for (const playerIndex of [-1, ...ctx.players.map((_, i) => i)]) {
    const observed = ctx.events.filter((e) => e.playerIndex === playerIndex);
    for (const event of ['question.opened', 'question.revealed'])
      assert.equal(
        observed.filter((e) => e.event === event).length,
        2,
        `Missing or duplicate ${event}`,
      );
    assert.equal(observed.filter((e) => e.event === 'game.finished').length, 1);
  }
}

export function validateRenderWorkload(env) {
  assert.equal(env.CLASSROOM_TARGET, 'https://robinhootatsha256.onrender.com');
  assert.equal(env.CLASSROOM_AUTHORIZED, 'one-30-then-three-30');
  assert.match(env.EXPECTED_REVISION ?? '', /^[a-f0-9]{40}$/);
  return { base: env.CLASSROOM_TARGET, revision: env.EXPECTED_REVISION };
}
