// Bounded local rehearsal. No .env loading, remote target, purge or production credentials.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openSync, writeFileSync, closeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cpus, totalmem, release } from 'node:os';
import { startApi } from './recovery/api.mjs';
import { validateLocalDatabase } from './classroom-workload.mjs';
import { classroomScenario } from './classroom-scenario.mjs';

validateLocalDatabase(process.env);
const output = openSync(
  process.argv[2] ?? '/tmp/robinhoot-classroom-local.json',
  'wx',
  0o600,
);
const results = {
  startedAt: new Date().toISOString(),
  timezone: 'America/Bogota',
  revision: execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim(),
  environment: {
    kind: 'isolated loopback, compiled AppModule, real PostgreSQL',
    node: process.version,
    platform: release(),
    cpu: cpus()[0].model,
    logicalCpus: cpus().length,
    hostMemoryBytes: totalmem(),
    dbPort: Number(process.env.DB_PORT),
    dbName: process.env.DB_NAME,
    transport:
      'direct websocket; no Origin (per admitted native-client policy)',
  },
  provisionalP95TargetMs: 500,
  measuredRenderCapacity: false,
  scenarios: [],
};

try {
  for (const count of [1, 3]) {
    results.scenarios.push(
      await classroomScenario(
        count,
        await startApi(undefined, randomBytes(48).toString('base64url')),
        results,
      ),
    );
    console.error(`Completed local ${count} x 30 workload`);
  }
  results.outcome = 'pass';
} catch (error) {
  results.outcome = 'fail';
  // Keep credentials/payloads out of the record; details remain local for diagnosis.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  results.finishedAt = new Date().toISOString();
  writeFileSync(output, JSON.stringify(results, null, 2) + '\n');
  closeSync(output);
}
