import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig, inspectDatabase } from './config.mjs';
import { startApi, createFixture, verifyFixture } from './api.mjs';

process.umask(0o077);
const root = resolve('artifacts/recovery/api62-20261204');
mkdirSync(root, { recursive: true, mode: 0o700 });
chmodSync(root, 0o700);
const privateFile = (name) => resolve(root, name);
const writeJson = (name, value) =>
  writeFileSync(privateFile(name), JSON.stringify(value, null, 2) + '\n', {
    mode: 0o600,
  });
const readJson = (name) => JSON.parse(readFileSync(privateFile(name), 'utf8'));
const command = process.argv[2];
const config = loadConfig();
const evidence = existsSync(privateFile('evidence.json'))
  ? readJson('evidence.json')
  : {
      scope:
        'Neon test project plus isolated loopback API; no Render deployment',
      project: 'long-king-51321058',
      sourceCommit: '',
      stages: {},
    };

async function run(executable, args, options = {}) {
  return new Promise((accept, reject) => {
    const child = spawn(executable, args, {
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let output = '';
    child.stdout?.on('data', (data) => {
      output += data;
    });
    let errors = '';
    child.stderr?.on('data', (data) => {
      errors += data;
    });
    const timer = setTimeout(() => child.kill('SIGTERM'), 180000);
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('Required recovery tool could not start'));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        writeFileSync(privateFile('last-tool-error.log'), errors, {
          mode: 0o600,
        });
        reject(
          new Error(
            'Recovery tool failed; private diagnostics retained locally',
          ),
        );
      } else accept(output.trim());
    });
  });
}

async function requireEmpty(kind) {
  const info = await inspectDatabase(config[kind]);
  if (info.objects !== 0)
    throw new Error(`${kind} is not empty; refusing destructive retry`);
  return info;
}

function apiEnvironment() {
  return { ...process.env, DATABASE_URL: config.env.SOURCE_DATABASE_URL };
}

async function seed() {
  if (existsSync(privateFile('fixture.json')))
    throw new Error('Fixture already exists; do not seed twice');
  await requireEmpty('source');
  await requireEmpty('restore');
  await run(process.execPath, ['dist/database/migrator.js'], {
    env: apiEnvironment(),
  });
  const jwt = `Recovery!aA1${randomBytes(32).toString('hex')}`;
  writeFileSync(privateFile('jwt.secret'), jwt, { mode: 0o600 });
  const api = await startApi(config.env.SOURCE_DATABASE_URL, jwt);
  try {
    const fixture = await createFixture(api.base);
    writeJson('fixture.json', fixture);
    await verifyFixture(api.base, fixture);
    return {
      mixedQuiz: true,
      completedReportVersion: fixture.report.version,
      score: 2000,
      nicknamePreserved: true,
      foreignOwnerDenied: true,
      apiBoundToLoopback: true,
    };
  } finally {
    await api.stop();
  }
}

async function pgTool(kind, args, io = {}) {
  const db = config[kind];
  return run(
    'docker',
    [
      'run',
      '--rm',
      '-i',
      '--network',
      'host',
      ...[
        'PGHOST',
        'PGPORT',
        'PGUSER',
        'PGPASSWORD',
        'PGDATABASE',
        'PGSSLMODE',
        'PGSSLROOTCERT',
        'PGCONNECT_TIMEOUT',
      ].flatMap((key) => ['-e', key]),
      'postgres:18-alpine',
      ...args,
    ],
    {
      env: {
        ...process.env,
        PGHOST: db.host,
        PGPORT: String(db.port),
        PGUSER: db.user,
        PGPASSWORD: db.password,
        PGDATABASE: db.database,
        PGSSLMODE: 'verify-full',
        PGSSLROOTCERT: 'system',
        PGCONNECT_TIMEOUT: '15',
      },
      ...io,
    },
  );
}

async function backup() {
  if (!evidence.stages.seed)
    throw new Error('Complete source API verification before backup');
  await inspectDatabase(config.source);
  await requireEmpty('restore');
  const version = await pgTool('source', ['pg_dump', '--version']);
  const fd = openSync(privateFile('source.dump'), 'wx', 0o600);
  try {
    await pgTool(
      'source',
      ['pg_dump', '--format=custom', '--no-owner', '--no-acl'],
      { stdio: ['ignore', fd, 'pipe'] },
    );
  } finally {
    closeSync(fd);
  }
  return {
    clientVersion: version,
    format: 'custom',
    sha256: createHash('sha256')
      .update(readFileSync(privateFile('source.dump')))
      .digest('hex'),
    exitCode: 0,
  };
}

async function restore() {
  if (!evidence.stages.backup) throw new Error('No verified backup stage');
  const dump = readFileSync(privateFile('source.dump'));
  if (
    createHash('sha256').update(dump).digest('hex') !==
    evidence.stages.backup.sha256
  )
    throw new Error('Backup checksum changed');
  await requireEmpty('restore');
  const fd = openSync(privateFile('source.dump'), 'r');
  try {
    await pgTool(
      'restore',
      [
        'pg_restore',
        '--dbname',
        config.restore.database,
        '--no-owner',
        '--no-acl',
        '--exit-on-error',
        '--single-transaction',
      ],
      { stdio: [fd, 'pipe', 'pipe'] },
    );
  } finally {
    closeSync(fd);
  }
  return {
    exitCode: 0,
    destinationWasEmpty: true,
    atomicTransaction: true,
    cleanOrDropUsed: false,
  };
}

async function verify() {
  if (!evidence.stages.restore) throw new Error('No successful restore stage');
  const info = await inspectDatabase(config.restore);
  const fixture = readJson('fixture.json');
  const api = await startApi(
    config.env.RESTORE_DATABASE_URL,
    readFileSync(privateFile('jwt.secret'), 'utf8'),
  );
  try {
    await verifyFixture(api.base, fixture);
    return {
      serverVersion: info.version,
      clientTlsVerified: true,
      freshApiAndPool: true,
      ownerLogin: true,
      exactQuizEquality: true,
      exactReportEquality: true,
      exactHistoryEquality: true,
      foreignOwnerDenied: true,
    };
  } finally {
    await api.stop();
  }
}

try {
  const operations = {
    preflight: async () => ({
      source: await requireEmpty('source'),
      restore: await requireEmpty('restore'),
    }),
    seed,
    backup,
    restore,
    verify,
  };
  if (!Object.hasOwn(operations, command))
    throw new Error('Choose preflight, seed, backup, restore or verify');
  const result = await operations[command]();
  evidence.sourceCommit = await run('git', ['rev-parse', 'HEAD']);
  evidence.stages[command] = {
    ...result,
    recordedAt: new Date().toISOString(),
  };
  writeJson('evidence.json', evidence);
  console.log(
    `${command}: passed. Private artifacts retained; no credentials printed.`,
  );
} catch (error) {
  writeFileSync(
    privateFile('last-stage-error.log'),
    String(error.stack ?? error),
    { mode: 0o600 },
  );
  console.error(
    `${command}: failed. No subsequent stage was attempted; inspect private diagnostics before retrying.`,
  );
  process.exitCode = 1;
}
