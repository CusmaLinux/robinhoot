import { isEmail } from 'class-validator';
import { corsOptions } from '../../cors.config';
import type { TeacherRegistrationPolicy } from '../application/ports/out/teacher-verification.port';

const institutionalDomain =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+edu\.co$/;

export function teacherRegistrationPolicy(
  env = process.env,
): TeacherRegistrationPolicy {
  const production = env.NODE_ENV === 'production';
  const mode =
    env.TEACHER_REGISTRATION_MODE ?? (production ? 'closed' : 'legacy');
  if (mode === 'closed' || (mode === 'legacy' && !production)) return { mode };
  if (mode !== 'verification') {
    throw new Error('Invalid TEACHER_REGISTRATION_MODE for this environment');
  }

  const addresses = institutionalEmails(
    env.TEACHER_EMAIL_DOMAIN,
    env.TEACHER_EMAIL_ALLOWLIST,
  );
  const exceptions = exceptionEmails(env.TEACHER_EMAIL_EXCEPTIONS);
  const uiUrl = verificationUiUrl(env);

  const smtpAppPassword = env.TEACHER_SMTP_APP_PASSWORD?.replaceAll(/\s/g, '');
  if (!smtpAppPassword) {
    throw new Error(
      'TEACHER_SMTP_APP_PASSWORD is required in verification mode',
    );
  }

  return {
    mode,
    uiUrl,
    allowedEmails: new Set([...addresses, ...exceptions]),
    smtpAppPassword,
  };
}

function institutionalEmails(
  configuredDomain: string | undefined,
  allowlist: string | undefined,
): string[] {
  const domain = configuredDomain?.trim().toLowerCase();
  if (!domain || domain.length > 253 || !institutionalDomain.test(domain)) {
    throw new Error(
      'TEACHER_EMAIL_DOMAIN must specify an exact .edu.co domain',
    );
  }

  const addresses = (allowlist ?? '')
    .split(',')
    .map((address) => address.trim().toLowerCase());
  if (
    addresses.some(
      (address) =>
        !isEmail(address, { allow_utf8_local_part: false }) ||
        address.slice(address.lastIndexOf('@') + 1) !== domain,
    )
  ) {
    throw new Error(
      'TEACHER_EMAIL_ALLOWLIST must contain approved domain addresses',
    );
  }
  return addresses;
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
    throw new Error(
      'TEACHER_EMAIL_EXCEPTIONS must contain exact email addresses',
    );
  }
  return exceptions;
}

function verificationUiUrl(env: NodeJS.ProcessEnv): string {
  try {
    const uiUrl = new URL(env.TEACHER_VERIFICATION_UI_URL ?? '');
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
      'TEACHER_VERIFICATION_UI_URL must be a URL on an allowed UI origin',
    );
  }
}
