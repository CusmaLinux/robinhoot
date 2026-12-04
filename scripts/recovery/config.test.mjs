import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from './config.mjs';

const host = 'ep-test-example.c-8.us-east-2.aws.neon.tech';
const env = {
  EXPECTED_NEON_PROJECT_ID: 'long-king-51321058',
  EXPECTED_NEON_DIRECT_HOST: host,
  SOURCE_DATABASE_URL: `postgresql://owner:secret@${host}/robinhoot_recovery_source_test`,
  RESTORE_DATABASE_URL: `postgresql://owner:secret@${host}/robinhoot_recovery_restore_test`,
};
test('accepts only distinct approved test database identities', () => {
  const config = validateConfig(env);
  assert.equal(config.source.database, 'robinhoot_recovery_source_test');
  assert.equal(config.restore.database, 'robinhoot_recovery_restore_test');
  assert.equal(config.source.ssl.rejectUnauthorized, true);
});
test('refuses swapped, equal, pooled, malformed and production destinations without leaking secrets', () => {
  for (const change of [
    { SOURCE_DATABASE_URL: env.RESTORE_DATABASE_URL },
    { RESTORE_DATABASE_URL: env.SOURCE_DATABASE_URL },
    { SOURCE_DATABASE_URL: 'postgresql://owner:secret@bad.example/neondb' },
    { SOURCE_DATABASE_URL: 'secret' },
    { EXPECTED_NEON_PROJECT_ID: 'production' },
    {
      EXPECTED_NEON_DIRECT_HOST:
        'ep-test-example-pooler.c-8.us-east-2.aws.neon.tech',
    },
    {
      EXPECTED_NEON_DIRECT_HOST:
        'ep-snowy-mountain-bd5q8cie.c-8.us-east-2.aws.neon.tech',
    },
  ])
    assert.throws(
      () => validateConfig({ ...env, ...change }),
      (error) =>
        error.message ===
        'Recovery configuration does not match the approved test destinations',
    );
});
