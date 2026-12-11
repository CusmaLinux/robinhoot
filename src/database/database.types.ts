import type { GameReport } from '../room/domain/game-report';
import { ColumnType, Generated } from 'kysely';
import type { QuizQuestion } from '../quiz/domain/quiz';

export interface UsersTable {
  id: Generated<string>;
  email: string;
  password_hash: string;
  token_version: number;
  created_at: ColumnType<Date, string | undefined, never>;
  roles: UserRole[];
}

type UserRole = 'user' | 'admin';

export interface Database {
  reports: ReportsTable;
  users: UsersTable;
  quizzes: QuizzesTable;
  teacher_sessions: TeacherSessionsTable;
  pending_teacher_registrations: PendingTeacherRegistrationsTable;
  teacher_email_allowlist: { email: string };
}

export interface PendingTeacherRegistrationsTable {
  email: string;
  password_hash: string;
  browser_key_hash: string;
  token_hash: string;
  token_expires_at: Date;
  next_send_at: Date;
  window_ends_at: Date;
  send_count: number;
}

export interface TeacherSessionsTable {
  id: string;
  user_id: string;
  token_version: number;
  refresh_hash: string;
  remember_me: boolean;
  idle_expires_at: Date;
  absolute_expires_at: Date;
}

export interface QuizzesTable {
  id: Generated<string>;
  owner_id: string;
  title: string;
  questions: ColumnType<QuizQuestion[], string, string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ReportsTable {
  room_id: string;
  owner_id: string;
  document: ColumnType<GameReport | null, string, null>;
}
