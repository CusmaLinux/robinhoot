import type {
  TeacherSession,
  TeacherSessionAccount,
} from '../../../domain/teacher-session';

export const TEACHER_REGISTRATION_POLICY = Symbol(
  'TEACHER_REGISTRATION_POLICY',
);
export type TeacherRegistrationPolicy =
  | { mode: 'legacy' | 'closed' }
  | {
      mode: 'verification';
      allowedEmails: ReadonlySet<string>;
      uiUrl: string;
      smtpAppPassword: string;
    };

export const TEACHER_VERIFICATION_MAIL = Symbol('TEACHER_VERIFICATION_MAIL');
export interface TeacherVerificationMailPort {
  send(email: string, token: string): Promise<void>;
}

export const TEACHER_VERIFICATION_REPOSITORY = Symbol(
  'TEACHER_VERIFICATION_REPOSITORY',
);

export interface VerificationAttempt {
  email: string;
  browserKeyHash: string;
  tokenHash: string;
}

export interface TeacherVerificationRepository {
  reserve(
    attempt: VerificationAttempt & { passwordHash: string },
  ): Promise<boolean>;
  resend(attempt: VerificationAttempt): Promise<boolean>;
  activate(
    proof: Omit<VerificationAttempt, 'email'>,
    allowedEmails: readonly string[],
    session: { id: string; refreshHash: string },
  ): Promise<(TeacherSession & TeacherSessionAccount) | undefined>;
}
