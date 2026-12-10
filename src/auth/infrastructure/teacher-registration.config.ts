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

  const domain = env.TEACHER_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!domain || domain.length > 253 || !institutionalDomain.test(domain)) {
    throw new Error(
      'TEACHER_EMAIL_DOMAIN must specify an exact .edu.co domain',
    );
  }

  const addresses = (env.TEACHER_EMAIL_ALLOWLIST ?? '')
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

  const exceptionList = env.TEACHER_EMAIL_EXCEPTIONS?.trim();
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

  let uiUrl: URL;
  try {
    uiUrl = new URL(env.TEACHER_VERIFICATION_UI_URL ?? '');
    const local =
      !production &&
      uiUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(uiUrl.hostname);
    if (
      (uiUrl.protocol !== 'https:' && !local) ||
      !corsOptions(env).origin.includes(uiUrl.origin) ||
      uiUrl.username ||
      uiUrl.password ||
      uiUrl.search ||
      uiUrl.hash
    ) {
      throw new Error();
    }
  } catch {
    throw new Error(
      'TEACHER_VERIFICATION_UI_URL must be a URL on an allowed UI origin',
    );
  }

  const smtpAppPassword = env.TEACHER_SMTP_APP_PASSWORD?.replaceAll(/\s/g, '');
  if (!smtpAppPassword) {
    throw new Error(
      'TEACHER_SMTP_APP_PASSWORD is required in verification mode',
    );
  }

  return {
    mode,
    uiUrl: uiUrl.href,
    allowedEmails: new Set([...addresses, ...exceptions]),
    smtpAppPassword,
  };
}
