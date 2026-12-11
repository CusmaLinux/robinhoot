import { isEmail } from 'class-validator';
import { parse } from 'csv-parse/sync';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../../database/database.types';
import { TEACHER_INSTITUTIONAL_DOMAIN } from '../../../domain/teacher-email';

const institutionalAddress = new RegExp(
  `^[^@\\s*]+@${TEACHER_INSTITUTIONAL_DOMAIN.replaceAll('.', '\\.')}$`,
);

function readCsv(csv: string): string[][] {
  try {
    return parse(csv, { bom: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new Error('Expected a CSV file with one email column');
  }
}

function parseRoster(csv: string): Set<string> {
  const records = readCsv(csv);
  const [header, ...rows] = records;
  if (header?.length !== 1 || header[0] !== 'email') {
    throw new Error('Expected a single CSV header named email');
  }

  return new Set(
    rows.map(([value], index) => {
      const email = value.trim().toLowerCase();
      if (
        !institutionalAddress.test(email) ||
        !isEmail(email, { allow_utf8_local_part: false })
      ) {
        throw new Error(
          `CSV record ${index + 2} must contain a valid @${TEACHER_INSTITUTIONAL_DOMAIN} address`,
        );
      }
      return email;
    }),
  );
}

async function applyChanges(
  db: Kysely<Database>,
  additions: string[],
  removals: string[],
) {
  if (removals.length) {
    await db
      .deleteFrom('teacher_email_allowlist')
      .where('email', 'in', removals)
      .execute();
  }
  if (additions.length) {
    await db
      .insertInto('teacher_email_allowlist')
      .values(additions.map((email) => ({ email })))
      .execute();
  }
}

export async function importTeacherAllowlist(
  db: Kysely<Database>,
  csv: string,
  apply = false,
) {
  const roster = parseRoster(csv);
  return db.transaction().execute(async (transaction) => {
    if (apply) {
      await sql`lock table teacher_email_allowlist in share row exclusive mode`.execute(
        transaction,
      );
    }
    const rows = await transaction
      .selectFrom('teacher_email_allowlist')
      .select('email')
      .execute();
    const current = new Set(rows.map(({ email }) => email));
    const additions = [...roster].filter((email) => !current.has(email)).sort();
    const removals = [...current].filter((email) => !roster.has(email)).sort();

    if (apply) await applyChanges(transaction, additions, removals);
    return { additions, removals };
  });
}
