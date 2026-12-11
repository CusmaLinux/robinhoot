import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql, type Expression } from 'kysely';
import { KYSELY_TOKEN } from '../../../../database/database.provider';
import type { Database } from '../../../../database/database.types';
import type {
  TeacherVerificationRepository,
  VerificationAttempt,
} from '../../../application/ports/out/teacher-verification.port';
import { insertTeacherSession } from './teacher-session.kysely.adapter';

const table = 'pending_teacher_registrations';
const now = sql<Date>`clock_timestamp()`;
const nextSendAt = sql<Date>`${now} + interval '60 seconds'`;
const windowEndsAt = sql<Date>`${now} + interval '24 hours'`;
const tokenExpiresAt = sql<Date>`${now} + interval '30 minutes'`;
const windowExpired = sql<boolean>`${sql.ref('pending_teacher_registrations.window_ends_at')} <= ${now}`;
const maxSends = 5;

function approvedEmail(
  email: Expression<string>,
  exceptions: readonly string[],
) {
  return sql<boolean>`(
    ${email} = any(${exceptions}::text[]) or exists (
      select 1 from teacher_email_allowlist as approved where approved.email = ${email}
    )
  )`;
}

async function hasAccount(db: Kysely<Database>, email: string) {
  return db
    .selectFrom('users')
    .select('id')
    .where(sql<string>`lower(email)`, '=', email)
    .executeTakeFirst();
}

@Injectable()
export class TeacherVerificationKyselyAdapter implements TeacherVerificationRepository {
  constructor(@Inject(KYSELY_TOKEN) private readonly db: Kysely<Database>) {}

  reserve(
    attempt: VerificationAttempt & { passwordHash: string },
    exceptions: readonly string[],
  ) {
    return this.db.transaction().execute(async (db) => {
      const { allowed } = await db
        .selectNoFrom(
          approvedEmail(sql.val(attempt.email), exceptions).as('allowed'),
        )
        .executeTakeFirstOrThrow();
      if (!allowed || (await hasAccount(db, attempt.email))) return false;
      const proof = {
        browser_key_hash: attempt.browserKeyHash,
        password_hash: attempt.passwordHash,
        token_hash: attempt.tokenHash,
        token_expires_at: tokenExpiresAt,
        next_send_at: nextSendAt,
      };
      const reserved = await db
        .insertInto(table)
        .values({
          ...proof,
          email: attempt.email,
          send_count: 1,
          window_ends_at: windowEndsAt,
        })
        .onConflict((oc) =>
          oc
            .column('email')
            .doUpdateSet({
              ...proof,
              send_count: sql<number>`case when ${windowExpired} then 1 else pending_teacher_registrations.send_count + 1 end`,
              window_ends_at: sql<Date>`case when ${windowExpired} then ${windowEndsAt} else pending_teacher_registrations.window_ends_at end`,
            })
            .where('pending_teacher_registrations.next_send_at', '<=', now)
            .where((eb) =>
              eb.or([
                windowExpired,
                eb('pending_teacher_registrations.send_count', '<', maxSends),
              ]),
            ),
        )
        .returning('email')
        .executeTakeFirst();
      if (!reserved) return false;

      // Activation can finish while the upsert waits for the pending row lock.
      if (await hasAccount(db, attempt.email)) {
        await db.deleteFrom(table).where('email', '=', attempt.email).execute();
        return false;
      }
      return true;
    });
  }

  async resend(attempt: VerificationAttempt, exceptions: readonly string[]) {
    const updated = await this.db
      .updateTable(table)
      .set({
        token_hash: attempt.tokenHash,
        token_expires_at: tokenExpiresAt,
        next_send_at: nextSendAt,
        send_count: sql<number>`send_count + 1`,
      })
      .where('email', '=', attempt.email)
      .where(approvedEmail(sql.ref(table + '.email'), exceptions))
      .where('browser_key_hash', '=', attempt.browserKeyHash)
      .where('next_send_at', '<=', now)
      .where('window_ends_at', '>', now)
      .where('send_count', '<', maxSends)
      .executeTakeFirst();
    return updated.numUpdatedRows === 1n;
  }

  activate(
    proof: Omit<VerificationAttempt, 'email'>,
    exceptions: readonly string[],
    credentials: { id: string; refreshHash: string },
  ) {
    return this.db.transaction().execute(async (db) => {
      const pending = await db
        .deleteFrom(table)
        .where('token_hash', '=', proof.tokenHash)
        .where('browser_key_hash', '=', proof.browserKeyHash)
        .where('token_expires_at', '>', now)
        .where(approvedEmail(sql.ref(table + '.email'), exceptions))
        .returning(['email', 'password_hash'])
        .executeTakeFirst();
      if (!pending || (await hasAccount(db, pending.email))) return;

      const account = await db
        .insertInto('users')
        .values({
          email: pending.email,
          password_hash: pending.password_hash,
          token_version: 1,
          roles: sql`'["user"]'::jsonb`,
        })
        .onConflict((oc) => oc.column('email').doNothing())
        .returning(['id', 'email', 'roles', 'token_version'])
        .executeTakeFirst();
      if (!account) return;

      const session = await insertTeacherSession(db, {
        ...credentials,
        userId: account.id,
        tokenVersion: account.token_version,
        rememberMe: false,
      });
      return { ...session, email: account.email, roles: account.roles };
    });
  }
}
