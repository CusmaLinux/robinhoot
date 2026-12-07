import type { Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('reports')
    .alterColumn('document', (column) => column.dropNotNull())
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // PostgreSQL rejects rollback if deleted reports have reserved room IDs.
  await db.schema
    .alterTable('reports')
    .alterColumn('document', (column) => column.setNotNull())
    .execute();
}
