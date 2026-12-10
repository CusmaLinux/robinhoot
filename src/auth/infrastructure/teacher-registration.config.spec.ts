import { teacherRegistrationPolicy } from './teacher-registration.config';

const production = {
  NODE_ENV: 'production',
  TEACHER_REGISTRATION_MODE: 'verification',
  TEACHER_EMAIL_DOMAIN: 'Example.edu.co',
  TEACHER_EMAIL_ALLOWLIST: ' Teacher@Example.edu.co ',
  CORS_ORIGIN: 'https://ui.example',
  TEACHER_VERIFICATION_UI_URL: 'https://ui.example/verify-teacher',
  TEACHER_SMTP_APP_PASSWORD: 'synthetic',
};

describe('teacher registration policy', () => {
  it('closes registration by default in production and rejects legacy mode', () => {
    expect(teacherRegistrationPolicy({ NODE_ENV: 'production' })).toEqual({
      mode: 'closed',
    });
    expect(() =>
      teacherRegistrationPolicy({
        NODE_ENV: 'production',
        TEACHER_REGISTRATION_MODE: 'legacy',
      }),
    ).toThrow('Invalid TEACHER_REGISTRATION_MODE');
  });

  it('normalizes the exact allowlisted address and rejects neighboring domains', () => {
    expect(teacherRegistrationPolicy(production)).toMatchObject({
      allowedEmails: new Set(['teacher@example.edu.co']),
    });
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        TEACHER_EMAIL_ALLOWLIST: 'teacher@sub.example.edu.co',
      }),
    ).toThrow('TEACHER_EMAIL_ALLOWLIST');
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        TEACHER_EMAIL_DOMAIN: 'example.com',
      }),
    ).toThrow('TEACHER_EMAIL_DOMAIN');
  });

  it('adds only configured exact external addresses to the institutional allowlist', () => {
    expect(
      teacherRegistrationPolicy({
        ...production,
        TEACHER_EMAIL_EXCEPTIONS: ' First@Example.com,second@example.net ',
      }),
    ).toMatchObject({
      allowedEmails: new Set([
        'teacher@example.edu.co',
        'first@example.com',
        'second@example.net',
      ]),
    });
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        TEACHER_EMAIL_EXCEPTIONS: '*@example.com',
      }),
    ).toThrow('TEACHER_EMAIL_EXCEPTIONS');
  });

  it('rejects verification links on unapproved or insecure production origins', () => {
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        TEACHER_VERIFICATION_UI_URL: 'https://untrusted.example/verify-teacher',
      }),
    ).toThrow('TEACHER_VERIFICATION_UI_URL');
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        CORS_ORIGIN: 'http://localhost:5173',
        TEACHER_VERIFICATION_UI_URL: 'http://localhost:5173/verify-teacher',
      }),
    ).toThrow('TEACHER_VERIFICATION_UI_URL');
  });
});
