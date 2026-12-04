import { readFileSync, statSync } from 'node:fs';
import { parse } from 'dotenv';
import pg from 'pg';

const names = {
  source: 'robinhoot_recovery_source_test',
  restore: 'robinhoot_recovery_restore_test',
};
const rejected = () =>
  new Error(
    'Recovery configuration does not match the approved test destinations',
  );

export function validateConfig(env) {
  const host = env.EXPECTED_NEON_DIRECT_HOST;
  if (
    env.EXPECTED_NEON_PROJECT_ID !== 'long-king-51321058' ||
    !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(host) ||
    host.includes('-pooler') ||
    host.startsWith('ep-snowy-mountain-bd5q8cie')
  )
    throw rejected();
  const result = {};
  for (const [kind, database] of Object.entries(names)) {
    try {
      const url = new URL(env[`${kind.toUpperCase()}_DATABASE_URL`]);
      const valid = [
        ['postgres:', 'postgresql:'].includes(url.protocol),
        url.hostname === host,
        decodeURIComponent(url.pathname) === `/${database}`,
        Boolean(url.username),
        Boolean(url.password),
        !url.port || url.port === '5432',
      ];
      if (!valid.every(Boolean)) throw rejected();
      result[kind] = {
        host,
        port: 5432,
        database,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        ssl: { rejectUnauthorized: true },
        connectionTimeoutMillis: 15000,
        query_timeout: 10000,
      };
    } catch {
      throw rejected();
    }
  }
  return result;
}

export function loadConfig() {
  const path = '.env.recovery.local';
  if (statSync(path).mode & 0o077)
    throw new Error('Recovery file must have private permissions');
  const env = parse(readFileSync(path));
  return { env, ...validateConfig(env) };
}

export async function inspectDatabase(config) {
  const client = new pg.Client(config);
  try {
    await client.connect();
    if (
      !client.connection.stream.encrypted ||
      !client.connection.stream.authorized
    )
      throw new Error('Client TLS verification failed');
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query(`select current_database() as database,
      current_setting('server_version_num') as version,
      (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname not in ('pg_catalog','information_schema')
       and n.nspname not like 'pg_toast%' and c.relkind in ('r','p','v','m','S','f')) as objects`);
    await client.query('ROLLBACK');
    if (
      rows[0].database !== config.database ||
      Number(rows[0].version) < 180000 ||
      Number(rows[0].version) >= 190000
    )
      throw new Error('Expected PostgreSQL 18 test database');
    return { ...rows[0], clientTlsVerified: true };
  } finally {
    await client.end();
  }
}
