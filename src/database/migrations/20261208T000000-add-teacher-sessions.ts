import type { Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('teacher_sessions')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) =>
      column.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('token_version', 'integer', (column) => column.notNull())
    .addColumn('refresh_hash', 'varchar(64)', (column) =>
      column.notNull().unique(),
    )
    .addColumn('remember_me', 'boolean', (column) => column.notNull())
    .addColumn('idle_expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('absolute_expires_at', 'timestamptz', (column) =>
      column.notNull(),
    )
    .execute();
  await db.schema
    .createIndex('teacher_sessions_user_id_idx')
    .on('teacher_sessions')
    .column('user_id')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('teacher_sessions').execute();
}
