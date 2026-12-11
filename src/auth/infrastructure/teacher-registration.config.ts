import { isEmail } from 'class-validator';
import { corsOptions } from '../../cors.config';
import type { TeacherRegistrationPolicy } from '../application/ports/out/teacher-verification.port';
import { TEACHER_INSTITUTIONAL_DOMAIN } from '../domain/teacher-email';

export function teacherRegistrationPolicy(
  env = process.env,
): TeacherRegistrationPolicy {
  const production = env.NODE_ENV === 'production';
  const mode = env.REGISTRATION_MODE ?? (production ? 'closed' : 'legacy');
  if (mode === 'closed' || (mode === 'legacy' && !production)) return { mode };
  if (mode !== 'verification') {
    throw new Error('Invalid REGISTRATION_MODE for this environment');
  }

  validateInstitutionalDomain(env.EMAIL_DOMAIN);
  const exceptions = exceptionEmails(env.EMAIL_EXCEPTIONS);
  const uiUrl = verificationUiUrl(env);

  return {
    mode,
    uiUrl,
    exceptions,
    gmail: {
      clientId: requiredSetting(env, 'GMAIL_CLIENT_ID'),
      clientSecret: requiredSetting(env, 'GMAIL_CLIENT_SECRET'),
      refreshToken: requiredSetting(env, 'GMAIL_REFRESH_TOKEN'),
    },
  };
}

function requiredSetting(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} is required in verification mode`);
  return value;
}

function validateInstitutionalDomain(domain = TEACHER_INSTITUTIONAL_DOMAIN) {
  if (domain.trim().toLowerCase() !== TEACHER_INSTITUTIONAL_DOMAIN) {
    throw new Error('EMAIL_DOMAIN must be itp.edu.co');
  }
}

function exceptionEmails(configuredExceptions?: string): string[] {
  const exceptionList = configuredExceptions?.trim();
  const exceptions = exceptionList
    ? exceptionList.split(',').map((address) => address.trim().toLowerCase())
    : [];
  if (
    exceptions.some(
      (address) =>
        address.includes('*') ||
        !isEmail(address, { allow_utf8_local_part: false }),
    )
  ) {
    throw new Error('EMAIL_EXCEPTIONS must contain exact email addresses');
  }
  return exceptions;
}

function verificationUiUrl(env: NodeJS.ProcessEnv): string {
  try {
    const uiUrl = new URL(env.VERIFICATION_UI_URL ?? '');
    const local =
      env.NODE_ENV !== 'production' &&
      uiUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(uiUrl.hostname);
    if (
      (uiUrl.protocol !== 'https:' && !local) ||
      !corsOptions(env).origin.includes(uiUrl.origin) ||
      [uiUrl.username, uiUrl.password, uiUrl.search, uiUrl.hash].some(Boolean)
    ) {
      throw new Error();
    }
    return uiUrl.href;
  } catch {
    throw new Error(
      'VERIFICATION_UI_URL must be a URL on an allowed UI origin',
    );
  }
}
