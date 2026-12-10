import { corsOptions } from '../../cors.config';
import type { RiskPolicy } from '../application/verify-public-form';

function required(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  if (!value || !/^\S+$/u.test(value))
    throw new Error(`${name} is required for reCAPTCHA enforcement`);
  return value;
}

function threshold(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  if (value === undefined) return 0.5;
  const score = Number(value);
  if (value.trim() === '' || !Number.isFinite(score) || score < 0 || score > 1)
    throw new Error(`${name} must be a number between 0 and 1`);
  return score;
}

export function publicFormRiskConfig(env = process.env) {
  const mode = env.RECAPTCHA_MODE ?? 'off';
  if (mode === 'off') return undefined;
  if (mode !== 'enforce')
    throw new Error('RECAPTCHA_MODE must be off or enforce');

  const projectId = required(env, 'RECAPTCHA_PROJECT_ID');
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))
    throw new Error('RECAPTCHA_PROJECT_ID must be a Google Cloud project ID');

  const siteKey = required(env, 'RECAPTCHA_SITE_KEY');
  const apiKey = required(env, 'RECAPTCHA_API_KEY');
  const policy: RiskPolicy = {
    origins: corsOptions(env).origin,
    thresholds: {
      teacher_login: threshold(env, 'RECAPTCHA_MIN_SCORE_TEACHER_LOGIN'),
      teacher_register: threshold(env, 'RECAPTCHA_MIN_SCORE_TEACHER_REGISTER'),
      room_join: threshold(env, 'RECAPTCHA_MIN_SCORE_ROOM_JOIN'),
    },
  };
  return { projectId, siteKey, apiKey, policy };
}
