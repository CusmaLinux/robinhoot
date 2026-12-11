import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { BCRYPT_SERVICE_PORT } from '../ports/out/bcrypt.service.port';
import type { BcryptServicePort } from '../ports/out/bcrypt.service.port';
import {
  TEACHER_REGISTRATION_POLICY,
  TEACHER_VERIFICATION_MAIL,
  TEACHER_VERIFICATION_REPOSITORY,
} from '../ports/out/teacher-verification.port';
import type {
  TeacherRegistrationPolicy,
  TeacherVerificationMailPort,
  TeacherVerificationRepository,
} from '../ports/out/teacher-verification.port';
import { TeacherSessionService } from './teacher-session.service';

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class TeacherVerificationService {
  private readonly logger = new Logger(TeacherVerificationService.name);

  constructor(
    @Inject(TEACHER_REGISTRATION_POLICY)
    readonly policy: TeacherRegistrationPolicy,
    @Inject(TEACHER_VERIFICATION_REPOSITORY)
    private readonly registrations: TeacherVerificationRepository,
    @Inject(TEACHER_VERIFICATION_MAIL)
    private readonly mail: TeacherVerificationMailPort,
    @Inject(BCRYPT_SERVICE_PORT)
    private readonly bcrypt: BcryptServicePort,
    private readonly sessions: TeacherSessionService,
  ) {}

  async register(email: string, password: string, browserKey: string) {
    const policy = this.requireVerification();
    email = email.toLowerCase();
    // Keep password hashing independent of allowlist membership.
    const passwordHash = await this.bcrypt.hash(password);
    const token = randomBytes(32).toString('base64url');
    if (
      await this.registrations.reserve(
        {
          email,
          passwordHash,
          browserKeyHash: digest(browserKey),
          tokenHash: digest(token),
        },
        policy.exceptions,
      )
    ) {
      this.deliver(email, token);
    }
    return { status: 'accepted' } as const;
  }

  async resend(email: string, browserKey: string) {
    const policy = this.requireVerification();
    email = email.toLowerCase();
    const token = randomBytes(32).toString('base64url');
    if (
      await this.registrations.resend(
        {
          email,
          browserKeyHash: digest(browserKey),
          tokenHash: digest(token),
        },
        policy.exceptions,
      )
    ) {
      this.deliver(email, token);
    }
    return { status: 'accepted' } as const;
  }

  verify(token: string, browserKey: string) {
    const policy = this.requireVerification();
    return this.sessions.issue((credentials) =>
      this.registrations.activate(
        { tokenHash: digest(token), browserKeyHash: digest(browserKey) },
        policy.exceptions,
        credentials,
      ),
    );
  }

  private requireVerification() {
    if (this.policy.mode !== 'verification') {
      throw new ServiceUnavailableException(
        'Teacher verification is unavailable',
      );
    }
    return this.policy;
  }

  private deliver(email: string, token: string): void {
    void this.mail.send(email, token).catch(() => {
      this.logger.warn('Teacher verification email delivery failed');
    });
  }
}
