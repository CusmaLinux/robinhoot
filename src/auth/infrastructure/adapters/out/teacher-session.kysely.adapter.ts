import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { Database } from '../../../../database/database.types';
import { KYSELY_TOKEN } from '../../../../database/database.provider';
import type { TeacherSessionRepositoryPort } from '../../../application/ports/out/teacher-session.repository.port';
import {
  TEACHER_SESSION_LIMITS,
  type TeacherSessionIdentity,
} from '../../../domain/teacher-session';

const now = sql<Date>`clock_timestamp()`;
const active = sql<boolean>`teacher_sessions.idle_expires_at > ${now}
  and teacher_sessions.absolute_expires_at > ${now}`;
const currentVersion = sql<boolean>`exists (
  select 1 from users
  where users.id = teacher_sessions.user_id
    and users.token_version = teacher_sessions.token_version
)`;
const nextIdleExpiry = sql<Date>`least(absolute_expires_at, ${now}
  + (case when remember_me then ${TEACHER_SESSION_LIMITS.persistent.idleSeconds}
          else ${TEACHER_SESSION_LIMITS.standard.idleSeconds} end)::integer
    * interval '1 second')`;
const sessionColumns = [
  'teacher_sessions.id',
  'teacher_sessions.user_id as userId',
  'teacher_sessions.token_version as tokenVersion',
  'teacher_sessions.remember_me as rememberMe',
  'teacher_sessions.absolute_expires_at as absoluteExpiresAt',
] as const;

export function insertTeacherSession(
  db: Kysely<Database>,
  input: TeacherSessionIdentity & { refreshHash: string; rememberMe: boolean },
) {
  const limits = input.rememberMe
    ? TEACHER_SESSION_LIMITS.persistent
    : TEACHER_SESSION_LIMITS.standard;

  return db
    .insertInto('teacher_sessions')
    .values({
      id: input.id,
      user_id: input.userId,
      token_version: input.tokenVersion,
      refresh_hash: input.refreshHash,
      remember_me: input.rememberMe,
      idle_expires_at: sql<Date>`${now} + ${limits.idleSeconds}::integer * interval '1 second'`,
      absolute_expires_at: sql<Date>`${now} + ${limits.absoluteSeconds}::integer * interval '1 second'`,
    })
    .returning(sessionColumns)
    .executeTakeFirstOrThrow();
}

@Injectable()
export class TeacherSessionKyselyAdapter implements TeacherSessionRepositoryPort {
  constructor(@Inject(KYSELY_TOKEN) private readonly db: Kysely<Database>) {}

  async create(
    input: TeacherSessionIdentity & {
      refreshHash: string;
      rememberMe: boolean;
    },
  ) {
    await this.db
      .deleteFrom('teacher_sessions')
      .where('user_id', '=', input.userId)
      .where((eb) => eb.or([eb.not(active), eb.not(currentVersion)]))
      .execute();

    return insertTeacherSession(this.db, input);
  }

  rotate(refreshHash: string, nextHash: string) {
    return this.db
      .updateTable('teacher_sessions')
      .from('users')
      .set({ refresh_hash: nextHash, idle_expires_at: nextIdleExpiry })
      .where('teacher_sessions.refresh_hash', '=', refreshHash)
      .whereRef('users.id', '=', 'teacher_sessions.user_id')
      .whereRef('users.token_version', '=', 'teacher_sessions.token_version')
      .where(active)
      .returning([...sessionColumns, 'users.email', 'users.roles'])
      .executeTakeFirst();
  }

  async touch(session: TeacherSessionIdentity): Promise<boolean> {
    const result = await this.db
      .updateTable('teacher_sessions')
      .set({ idle_expires_at: nextIdleExpiry })
      .where('id', '=', session.id)
      .where('user_id', '=', session.userId)
      .where('token_version', '=', session.tokenVersion)
      .where(active)
      .where(currentVersion)
      .executeTakeFirst();
    return result.numUpdatedRows === 1n;
  }

  async revokeAccount(refreshHash: string): Promise<boolean> {
    const result = await this.db
      .updateTable('users')
      .from('teacher_sessions')
      .set({ token_version: sql`users.token_version + 1` })
      .whereRef('users.id', '=', 'teacher_sessions.user_id')
      .whereRef('users.token_version', '=', 'teacher_sessions.token_version')
      .where('teacher_sessions.refresh_hash', '=', refreshHash)
      .where(active)
      .executeTakeFirst();
    return result.numUpdatedRows === 1n;
  }
}
