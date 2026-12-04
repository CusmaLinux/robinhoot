import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execute = promisify(execFile);
test('refuses synthetic writes unless the exact target is acknowledged', async () => {
  const result = await execute(
    process.execPath,
    ['scripts/verify-ui-session.mjs'],
    {
      env: {
        ...process.env,
        API_ORIGIN: 'https://example.invalid',
        UI_ORIGIN: 'https://robinhoot-ui.pages.dev',
        EXPECTED_REVISION: 'a'.repeat(40),
        SYNTHETIC_DATA_TARGET: '',
      },
    },
  ).catch((error) => error);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Explicit synthetic-data target required/);
});

test('rejects remote HTTP before making a request', async () => {
  const result = await execute(
    process.execPath,
    ['scripts/verify-ui-session.mjs'],
    {
      env: {
        ...process.env,
        API_ORIGIN: 'http://example.invalid',
        UI_ORIGIN: 'https://robinhoot-ui.pages.dev',
        EXPECTED_REVISION: 'a'.repeat(40),
        SYNTHETIC_DATA_TARGET: 'http://example.invalid',
      },
    },
  ).catch((error) => error);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /check exact origins/);
});

test('wrong deployed revision prevents registration and redacts response data', async () => {
  const requests = [];
  const sentinel = 'private-response-sentinel';
  const ui = 'https://robinhoot-ui.pages.dev';
  const server = createServer((request, response) => {
    requests.push(request.url);
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': ui,
      'Access-Control-Allow-Credentials': 'true',
    });
    response.end(JSON.stringify({ revision: sentinel }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const api = `http://127.0.0.1:${server.address().port}`;
  try {
    const result = await execute(
      process.execPath,
      ['scripts/verify-ui-session.mjs'],
      {
        env: {
          ...process.env,
          API_ORIGIN: api,
          UI_ORIGIN: ui,
          EXPECTED_REVISION: 'a'.repeat(40),
          SYNTHETIC_DATA_TARGET: api,
        },
      },
    ).catch((error) => error);
    assert.equal(result.code, 1);
    assert.deepEqual(requests, ['/health/ready']);
    assert.equal(JSON.parse(result.stdout).pass, false);
    assert.equal(JSON.parse(result.stdout).stage, 'readiness');
    assert.ok(!(result.stdout + result.stderr).includes(sentinel));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('existing evidence is preserved before any network access', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ui-session-'));
  const path = join(directory, 'evidence.json');
  await writeFile(path, 'retained evidence');
  try {
    const result = await execute(
      process.execPath,
      ['scripts/verify-ui-session.mjs', path],
      {
        env: {
          ...process.env,
          API_ORIGIN: 'https://example.invalid',
          UI_ORIGIN: 'https://robinhoot-ui.pages.dev',
          EXPECTED_REVISION: 'a'.repeat(40),
          SYNTHETIC_DATA_TARGET: 'https://example.invalid',
        },
      },
    ).catch((error) => error);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /unused output path/);
    assert.equal(await readFile(path, 'utf8'), 'retained evidence');
  } finally {
    await rm(directory, { recursive: true });
  }
});
