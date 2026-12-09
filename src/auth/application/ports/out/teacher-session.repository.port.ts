import type {
  TeacherSession,
  TeacherSessionAccount,
  TeacherSessionIdentity,
} from '../../../domain/teacher-session';

export const TEACHER_SESSION_REPOSITORY_PORT = Symbol(
  'TEACHER_SESSION_REPOSITORY_PORT',
);

export interface TeacherSessionRepositoryPort {
  create(
    input: TeacherSessionIdentity & {
      refreshHash: string;
      rememberMe: boolean;
    },
  ): Promise<TeacherSession>;
  rotate(
    refreshHash: string,
    nextHash: string,
  ): Promise<(TeacherSession & TeacherSessionAccount) | undefined>;
  touch(session: TeacherSessionIdentity): Promise<boolean>;
  revokeAccount(refreshHash: string): Promise<boolean>;
}
