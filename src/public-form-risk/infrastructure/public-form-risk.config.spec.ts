import { publicFormRiskConfig } from './public-form-risk.config';

const googleEnv = {
  RECAPTCHA_MODE: 'enforce',
  RECAPTCHA_PROJECT_ID: 'robinhoot',
  RECAPTCHA_SITE_KEY: 'public-site-key',
  RECAPTCHA_API_KEY: 'synthetic-key',
  CORS_ORIGIN: 'https://robinhoot-ui.pages.dev',
};

it('keeps the compatibility mode when enforcement is unset', () => {
  expect(publicFormRiskConfig({})).toBeUndefined();
});

it('uses the configured origins and a separate threshold for each action', () => {
  expect(
    publicFormRiskConfig({
      ...googleEnv,
      RECAPTCHA_MIN_SCORE_TEACHER_REGISTER: '0.7',
    })?.policy,
  ).toEqual({
    origins: ['https://robinhoot-ui.pages.dev'],
    thresholds: { teacher_login: 0.5, teacher_register: 0.7, room_join: 0.5 },
  });
});

it.each([
  ['RECAPTCHA_MODE', 'on'],
  ['RECAPTCHA_PROJECT_ID', ''],
  ['RECAPTCHA_PROJECT_ID', 'invalid/project'],
  ['RECAPTCHA_SITE_KEY', ''],
  ['RECAPTCHA_API_KEY', ''],
  ['RECAPTCHA_MIN_SCORE_ROOM_JOIN', '1.5'],
  ['CORS_ORIGIN', 'https://example.test/path'],
])('fails to initialize when %s is invalid', (key, value) => {
  expect(() => publicFormRiskConfig({ ...googleEnv, [key]: value })).toThrow(
    key,
  );
});
