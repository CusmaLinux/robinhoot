import assert from 'node:assert/strict';
import test from 'node:test';
import { validateLocalDatabase } from './classroom-workload.mjs';

test('workload rejects shared, implicit and URL database destinations before writes', () => {
  const local = {
    DB_HOST: '127.0.0.1',
    DB_PORT: '55465',
    DB_NAME: 'classroom_test',
    DB_USER: 'test',
    DB_PASSWORD: 'test',
  };
  assert.doesNotThrow(() => validateLocalDatabase(local));
  for (const env of [
    {},
    { ...local, DATABASE_URL: 'postgres://shared' },
    { ...local, DB_HOST: 'remote' },
    { ...local, DB_NAME: 'production' },
    { ...local, DB_PORT: '' },
  ]) {
    assert.throws(() => validateLocalDatabase(env));
  }
});

test('latency summary retains every outcome and uses nearest-rank p95', async () => {
  const { summarize } = await import('./classroom-workload.mjs');
  const samples = Array.from({ length: 20 }, (_, i) => ({
    event: 'answer.submit',
    outcome: i === 19 ? 'LATE_ANSWER' : 'accepted',
    ms: i + 1,
  }));
  const result = summarize(samples);
  assert.equal(result['answer.submit'].p95Ms, 19);
  assert.deepEqual(result['answer.submit'].outcomes, {
    accepted: 19,
    LATE_ANSWER: 1,
  });
  assert.equal(result['answer.submit'].count, 20);
});

test('broadcast verification fails on a foreign room instead of reporting isolation success', async () => {
  const { verifyBroadcasts } = await import('./classroom-workload.mjs');
  assert.throws(
    () =>
      verifyBroadcasts({
        room: { roomId: 'own' },
        players: [],
        events: [{ event: 'lobby.roster', state: { roomId: 'foreign' } }],
      }),
    /Foreign lobby.roster/,
  );
});

test('hosted workload requires the exact approved Render origin and revision', async () => {
  const { validateRenderWorkload } = await import('./classroom-workload.mjs');
  const config = {
    CLASSROOM_TARGET: 'https://robinhootatsha256.onrender.com',
    EXPECTED_REVISION: 'a'.repeat(40),
    CLASSROOM_AUTHORIZED: 'one-30-then-three-30',
  };
  assert.doesNotThrow(() => validateRenderWorkload(config));
  for (const env of [
    {},
    { ...config, CLASSROOM_TARGET: 'https://other.example' },
    { ...config, EXPECTED_REVISION: '' },
    { ...config, CLASSROOM_AUTHORIZED: '' },
  ])
    assert.throws(() => validateRenderWorkload(env));
});
