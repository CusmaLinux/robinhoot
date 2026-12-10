import { GoogleAssessment } from './google-assessment';

const fetchAssessment = jest.fn<
  ReturnType<typeof fetch>,
  Parameters<typeof fetch>
>();
const google = new GoogleAssessment(
  'robinhoot-test',
  'site-key',
  'secret-key',
  fetchAssessment,
);
const createdAt = '2026-12-10T20:00:00.000Z';

beforeEach(() => fetchAssessment.mockReset());

it('posts an assessment with the key in a header and maps verified properties', async () => {
  fetchAssessment.mockResolvedValueOnce(
    Response.json({
      tokenProperties: {
        valid: true,
        action: 'room_join',
        hostname: 'localhost',
        createTime: createdAt,
      },
      riskAnalysis: { score: 0.7 },
    }),
  );

  await expect(google.assess('opaque-token', 'room_join')).resolves.toEqual({
    valid: true,
    action: 'room_join',
    hostname: 'localhost',
    createdAt: Date.parse(createdAt),
    score: 0.7,
  });
  expect(fetchAssessment).toHaveBeenCalledWith(
    'https://recaptchaenterprise.googleapis.com/v1/projects/robinhoot-test/assessments',
    expect.objectContaining({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': 'secret-key',
      },
      body: JSON.stringify({
        event: {
          token: 'opaque-token',
          expectedAction: 'room_join',
          siteKey: 'site-key',
        },
      }),
      redirect: 'error',
    }),
  );
  expect(fetchAssessment.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
});

it.each(['EXPIRED', 'DUPE', 'MALFORMED'])(
  'maps Google invalid reason %s to rejection',
  async (invalidReason) => {
    fetchAssessment.mockResolvedValueOnce(
      Response.json({ tokenProperties: { valid: false, invalidReason } }),
    );
    await expect(google.assess('opaque-token', 'room_join')).resolves.toEqual({
      valid: false,
    });
  },
);

it.each([403, 429, 502])(
  'fails on provider HTTP %s without exposing body or retrying',
  async (status) => {
    fetchAssessment.mockResolvedValueOnce(
      new Response('private detail', { status }),
    );
    await expect(google.assess('opaque-token', 'room_join')).rejects.toThrow(
      'Google assessment unavailable',
    );
    expect(fetchAssessment).toHaveBeenCalledTimes(1);
  },
);

it('fails on a response missing score and action', async () => {
  fetchAssessment.mockResolvedValueOnce(
    Response.json({ tokenProperties: { valid: true } }),
  );
  await expect(google.assess('opaque-token', 'room_join')).rejects.toThrow(
    'Google assessment unavailable',
  );
});

it('fails after the fetch aborts without reusing the token', async () => {
  fetchAssessment.mockRejectedValueOnce(
    new DOMException('private detail', 'TimeoutError'),
  );
  await expect(google.assess('opaque-token', 'room_join')).rejects.toThrow(
    'Google assessment unavailable',
  );
  expect(fetchAssessment).toHaveBeenCalledTimes(1);
});
