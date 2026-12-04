// Explicitly approved bounded synthetic workload; no provider mutation or SQL access.
import assert from 'node:assert/strict';
import { openSync, writeFileSync, closeSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { validateRenderWorkload } from './classroom-workload.mjs';
import { classroomScenario } from './classroom-scenario.mjs';

const config = validateRenderWorkload(process.env);
assert.ok(process.argv[2], 'New evidence output path required');
const output = openSync(process.argv[2], 'wx', 0o600);
const manifest = openSync(process.argv[2] + '.fixtures.jsonl', 'wx', 0o600);
const results = {
  startedAt: new Date().toISOString(),
  timezone: 'America/Bogota',
  target: config.base,
  expectedRevision: config.revision,
  authorization:
    'User explicitly authorized one 30-player room followed by three provisional 30-player rooms in this chat; no deployment, fault injection or cleanup',
  environment: {
    node: process.version,
    transport: 'direct WSS, exact production UI Origin',
    apiInstances: 'one Render Free instance (maintainer confirmed)',
    database: 'Neon, accessed only through API',
    backendResources:
      'Not observable through public API; no provider credentials used',
  },
  provisionalP95TargetMs: 500,
  scenarios: [],
  fixtures: [],
};
const fixtures = new Map();
let cohorts = 0;
async function readiness() {
  const response = await fetch(config.base + '/health/ready', {
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.status, 'ok');
  assert.equal(state.revision, config.revision, 'Deployed revision changed');
  return state;
}
async function beforeAdmission() {
  const wait = cohorts > 0 && cohorts % 2 === 0 ? 61000 : 0;
  // Keep each tool-facing wait below sixty seconds while retaining the full window.
  if (wait) {
    console.error('Waiting for admission budget');
    await delay(31000);
    await delay(30000);
  }
  cohorts++;
  return wait;
}
try {
  results.before = await readiness();
  for (const count of [1, 3]) {
    const api = {
      base: config.base,
      resources: async () => null,
      stop: async () => {},
    };
    results.scenarios.push(
      await classroomScenario(count, api, results, {
        headers: { Origin: 'https://robinhoot-ui.pages.dev' },
        pollMs: 500,
        beforeAdmission,
        resourceMethod:
          'Client CPU and lifetime peak RSS only. Render/Neon CPU and memory not exposed by public API; not measured.',
        onFixture(fixture) {
          fixtures.set(fixture.email, { ...fixture });
          writeFileSync(manifest, JSON.stringify(fixture) + '\n');
        },
      }),
    );
    console.error(`Completed Render ${count} x 30 workload`);
    await readiness();
  }
  results.after = await readiness();
  results.outcome = 'pass';
} catch (error) {
  results.outcome = 'fail';
  results.failure = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  results.finishedAt = new Date().toISOString();
  results.fixtures = [...fixtures.values()];
  writeFileSync(output, JSON.stringify(results, null, 2) + '\n');
  closeSync(output);
  closeSync(manifest);
}
