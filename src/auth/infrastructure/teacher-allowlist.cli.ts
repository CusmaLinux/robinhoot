import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { migrationContext } from '../../database/migration-context';
import { importTeacherAllowlist } from './adapters/out/teacher-allowlist.import';

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: 'boolean', default: false } },
  });
  if (positionals.length !== 1) {
    throw new Error(
      'Usage: pnpm run teachers:allowlist <roster.csv> [--apply]',
    );
  }

  const csv = await readFile(positionals[0], 'utf8');
  const { db } = migrationContext();
  const apply = values.apply ?? false;
  try {
    const changes = await importTeacherAllowlist(db, csv, apply);
    console.log(JSON.stringify({ applied: apply, ...changes }, null, 2));
  } finally {
    await db.destroy();
  }
}

void run().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Allowlist import failed',
  );
  process.exitCode = 1;
});
