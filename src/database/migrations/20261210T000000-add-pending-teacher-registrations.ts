import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('pending_teacher_registrations')
    .addColumn('email', 'varchar(254)', (column) => column.primaryKey())
    .addColumn('password_hash', 'text', (column) => column.notNull())
    .addColumn('browser_key_hash', 'varchar(64)', (column) => column.notNull())
    .addColumn('token_hash', 'varchar(64)', (column) =>
      column.notNull().unique(),
    )
    .addColumn('token_expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('next_send_at', 'timestamptz', (column) => column.notNull())
    .addColumn('window_ends_at', 'timestamptz', (column) => column.notNull())
    .addColumn('send_count', 'integer', (column) => column.notNull())
    .execute();

  await sql`create index users_email_lower_idx on users (lower(email))`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('users_email_lower_idx').execute();
  await db.schema.dropTable('pending_teacher_registrations').execute();
}
