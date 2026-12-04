import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { openSync, closeSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { startApi } from './recovery/api.mjs';
import { validateLocalDatabase } from './classroom-workload.mjs';
import { classroomScenario } from './classroom-scenario.mjs';

test(
  'thirty-guest mixed game completes after guest and host restoration',
  {
    timeout: 60000,
  },
  async () => {
    validateLocalDatabase(process.env);
    // Reserve evidence before any writes; never overwrite an earlier rehearsal.
    const output = process.env.PILOT_EVIDENCE_OUTPUT
      ? openSync(process.env.PILOT_EVIDENCE_OUTPUT, 'wx', 0o600)
      : undefined;
    const evidence = {
      startedAt: new Date().toISOString(),
      baseCommit: execFileSync('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
      scope: 'compiled loopback API; dedicated PostgreSQL; no shared service',
      database: {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        name: process.env.DB_NAME,
      },
      fingerprintsSha256: Object.fromEntries(
        [
          'scripts/pilot-rehearsal.test.mjs',
          'scripts/classroom-scenario.mjs',
          'scripts/classroom-workload.mjs',
          'scripts/recovery/api.mjs',
          'scripts/recovery/api-process.mjs',
        ].map((path) => [
          path,
          createHash('sha256').update(readFileSync(path)).digest('hex'),
        ]),
      ),
      scenarios: [],
      outcome: 'fail',
    };
    try {
      const result = await classroomScenario(
        1,
        await startApi(undefined, randomBytes(48).toString('base64url')),
        evidence,
        { restoreClients: true, headers: { Origin: 'http://localhost:5173' } },
      );
      evidence.scenarios.push(result);
      assert.equal(result.restoredGuests, 1);
      assert.equal(result.restoredHosts, 1);
      evidence.outcome = 'pass';
    } finally {
      evidence.finishedAt = new Date().toISOString();
      if (output !== undefined) {
        writeFileSync(output, JSON.stringify(evidence, null, 2) + '\n');
        closeSync(output);
      }
    }
  },
);
