import { teacherRegistrationPolicy } from './teacher-registration.config';

const production = {
  NODE_ENV: 'production',
  REGISTRATION_MODE: 'verification',
  EMAIL_DOMAIN: 'Itp.edu.co',
  CORS_ORIGIN: 'https://robinhoot-ui.pages.dev',
  VERIFICATION_UI_URL: 'https://robinhoot-ui.pages.dev/verify-teacher',
  GMAIL_CLIENT_ID: 'synthetic-client',
  GMAIL_CLIENT_SECRET: 'synthetic-secret',
  GMAIL_REFRESH_TOKEN: 'synthetic-refresh-token',
};

describe('teacher registration policy', () => {
  it('closes registration by default in production and rejects legacy mode', () => {
    expect(teacherRegistrationPolicy({ NODE_ENV: 'production' })).toEqual({
      mode: 'closed',
    });
    expect(() =>
      teacherRegistrationPolicy({
        NODE_ENV: 'production',
        REGISTRATION_MODE: 'legacy',
      }),
    ).toThrow('Invalid REGISTRATION_MODE');
  });

  it.each(['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'])(
    'requires %s in verification mode',
    (name) => {
      expect(() =>
        teacherRegistrationPolicy({ ...production, [name]: ' ' }),
      ).toThrow(`${name} is required`);
    },
  );

  it('defaults the institutional domain to itp.edu.co', () => {
    expect(
      teacherRegistrationPolicy({
        ...production,
        EMAIL_DOMAIN: undefined,
      }),
    ).toMatchObject({
      mode: 'verification',
    });
  });

  it('uses the verification URL on the exact production UI origin', () => {
    expect(teacherRegistrationPolicy(production)).toMatchObject({
      uiUrl: 'https://robinhoot-ui.pages.dev/verify-teacher',
    });
  });

  it('rejects a different institutional domain', () => {
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        EMAIL_DOMAIN: 'another.edu.co',
      }),
    ).toThrow('EMAIL_DOMAIN');
  });

  it('normalizes configured exact external address exceptions', () => {
    expect(
      teacherRegistrationPolicy({
        ...production,
        EMAIL_EXCEPTIONS: ' First@Example.com,second@example.net ',
      }),
    ).toMatchObject({
      exceptions: ['first@example.com', 'second@example.net'],
    });
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        EMAIL_EXCEPTIONS: '*@example.com',
      }),
    ).toThrow('EMAIL_EXCEPTIONS');
  });

  it('rejects verification links on unapproved or insecure production origins', () => {
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        VERIFICATION_UI_URL: 'https://untrusted.example/verify-teacher',
      }),
    ).toThrow('VERIFICATION_UI_URL');
    expect(() =>
      teacherRegistrationPolicy({
        ...production,
        CORS_ORIGIN: 'http://localhost:5173',
        VERIFICATION_UI_URL: 'http://localhost:5173/verify-teacher',
      }),
    ).toThrow('VERIFICATION_UI_URL');
  });
});
