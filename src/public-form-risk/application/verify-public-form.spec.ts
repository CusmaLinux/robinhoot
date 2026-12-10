import { PublicFormVerifier } from './verify-public-form';
import type { Assessment } from './verify-public-form';

const origin = 'http://localhost:5173';
const assess = jest.fn<Promise<Assessment>, [string, string]>();
const verifier = new PublicFormVerifier(
  {
    origins: [origin],
    thresholds: { teacher_login: 0.5, teacher_register: 0.7, room_join: 0.5 },
  },
  { assess },
);
const validAssessment = () => ({
  valid: true as const,
  action: 'teacher_login',
  hostname: 'localhost',
  createdAt: Date.now() - 1000,
  score: 0.5,
});

beforeEach(() => assess.mockReset().mockResolvedValue(validAssessment()));

it.each([undefined, null, 17, '', 'space in token', 'a'.repeat(4097)])(
  'rejects malformed input without assessment',
  async (token) => {
    await expect(
      verifier.verify('teacher_login', token, origin),
    ).rejects.toMatchObject({ code: 'RECAPTCHA_REQUIRED' });
    expect(assess).not.toHaveBeenCalled();
  },
);

it('accepts the threshold score and uses the server-selected action', async () => {
  await expect(
    verifier.verify('teacher_login', 'opaque-token', origin),
  ).resolves.toBeUndefined();
  expect(assess).toHaveBeenCalledWith('opaque-token', 'teacher_login');
});

it.each([undefined, 'https://localhost:5173', 'http://localhost:3000'])(
  'rejects an absent or unlisted origin before consuming the token',
  async (requestOrigin) => {
    await expect(
      verifier.verify('teacher_login', 'opaque-token', requestOrigin),
    ).rejects.toMatchObject({ code: 'RECAPTCHA_REJECTED' });
    expect(assess).not.toHaveBeenCalled();
  },
);

it.each([
  ['invalid or provider-reported duplicate', () => ({ valid: false as const })],
  ['wrong action', () => ({ ...validAssessment(), action: 'room_join' })],
  [
    'wrong hostname',
    () => ({ ...validAssessment(), hostname: 'wrong.example' }),
  ],
  [
    'expired',
    () => ({ ...validAssessment(), createdAt: Date.now() - 120_001 }),
  ],
  [
    'future-dated',
    () => ({ ...validAssessment(), createdAt: Date.now() + 60_000 }),
  ],
  ['below threshold', () => ({ ...validAssessment(), score: 0.49 })],
])('rejects %s assessments', async (_name, response) => {
  assess.mockResolvedValueOnce(response());
  await expect(
    verifier.verify('teacher_login', 'opaque-token', origin),
  ).rejects.toMatchObject({ code: 'RECAPTCHA_REJECTED' });
});

it('turns a provider failure into a recoverable public error', async () => {
  assess.mockRejectedValueOnce(new Error('private provider detail'));
  await expect(
    verifier.verify('teacher_login', 'opaque-token', origin),
  ).rejects.toMatchObject({ code: 'RECAPTCHA_UNAVAILABLE' });
  expect(assess).toHaveBeenCalledTimes(1);
});
