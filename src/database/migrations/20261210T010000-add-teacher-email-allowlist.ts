import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('teacher_email_allowlist')
    .addColumn('email', 'varchar(254)', (column) => column.primaryKey())
    .addCheckConstraint(
      'teacher_email_allowlist_institutional_email',
      sql`email = lower(email) and email ~ '^[^@[:space:]*]+@itp[.]edu[.]co$'`,
    )
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('teacher_email_allowlist').execute();
}
