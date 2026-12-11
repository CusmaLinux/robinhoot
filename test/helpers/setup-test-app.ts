import { LOBBY_RUNTIME_PORT } from '../../src/room/application/ports/out/lobby-runtime.port';
import type { LobbyRuntimePort } from '../../src/room/application/ports/out/lobby-runtime.port';
import { QUESTION_RUNTIME_PORT } from '../../src/room/application/ports/out/question-runtime.port';
import type { QuestionRuntimePort } from '../../src/room/application/ports/out/question-runtime.port';
import {
  INestApplication,
  ValidationPipe,
  type NestApplicationOptions,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { AppModule } from '../../src/app.module';
import { KYSELY_TOKEN } from '../../src/database/database.provider';
import { Database } from '../../src/database/database.types';
import { TestPool } from './test-pool';

import { TEACHER_VERIFICATION_MAIL } from '../../src/auth/application/ports/out/teacher-verification.port';
import type { TeacherVerificationMailPort } from '../../src/auth/application/ports/out/teacher-verification.port';

function createTestPool(maxConnections: number): TestPool {
  return new TestPool({
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'robinhoot',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    max: maxConnections,
  });
}

export async function createTestApp(
  options: {
    validation?: boolean;
    lobbyRuntime?: LobbyRuntimePort;
    questionRuntime?: QuestionRuntimePort;
    cors?: NestApplicationOptions['cors'];
    maxConnections?: number;
    teacherVerificationMail?: TeacherVerificationMailPort;
  } = {},
): Promise<{
  app: INestApplication;
  pool: TestPool;
  db: Kysely<Database>;
}> {
  const pool = createTestPool(options.maxConnections ?? 1);

  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });

  const builder = Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(KYSELY_TOKEN)
    .useValue(db);
  if (options.lobbyRuntime)
    builder.overrideProvider(LOBBY_RUNTIME_PORT).useValue(options.lobbyRuntime);
  if (options.questionRuntime)
    builder
      .overrideProvider(QUESTION_RUNTIME_PORT)
      .useValue(options.questionRuntime);
  if (options.teacherVerificationMail)
    builder
      .overrideProvider(TEACHER_VERIFICATION_MAIL)
      .useValue(options.teacherVerificationMail);
  const moduleFixture: TestingModule = await builder.compile();

  const app = moduleFixture.createNestApplication({ cors: options.cors });
  if (options.validation) {
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
  }
  await app.init();

  return { app, pool, db };
}

export async function beginTransaction(pool: TestPool): Promise<void> {
  const client = await pool.connect();
  await client.query('BEGIN');
  pool.transactionClient = client;
}

export async function rollbackTransaction(pool: TestPool): Promise<void> {
  if (pool.transactionClient) {
    await pool.transactionClient.query('ROLLBACK');
    pool.transactionClient.release();
    pool.transactionClient = null;
  }
}

export async function destroyTestApp(
  app: INestApplication,
  db: Kysely<Database>,
): Promise<void> {
  await db.destroy();
  await app.close();
}
