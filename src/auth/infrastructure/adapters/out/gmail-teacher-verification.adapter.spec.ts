import { GmailTeacherVerificationAdapter } from './gmail-teacher-verification.adapter';

const oauthResponse = (value = 'access-token') =>
  Response.json({ access_token: value, expires_in: 3599 });

describe('GmailTeacherVerificationAdapter', () => {
  const createAdapter = () =>
    new GmailTeacherVerificationAdapter({
      mode: 'verification',
      uiUrl: 'https://robinhoot-ui.pages.dev/verify-teacher',
      exceptions: [],
      gmail: {
        clientId: 'synthetic-client',
        clientSecret: 'synthetic-secret',
        refreshToken: 'synthetic-refresh',
      },
    });

  afterEach(() => jest.restoreAllMocks());

  it('exchanges the refresh token and sends MIME through HTTPS from the dedicated mailbox', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(oauthResponse())
      .mockResolvedValueOnce(Response.json({ id: 'message-id' }));

    await createAdapter().send('teacher@itp.edu.co', 'test-token');

    const [[exchangeUrl, exchange], [deliveryUrl, delivery]] =
      request.mock.calls;
    expect(exchangeUrl).toBe('https://oauth2.googleapis.com/token');
    expect(exchange?.method).toBe('POST');
    expect(await new Response(exchange?.body).text()).toBe(
      'client_id=synthetic-client&client_secret=synthetic-secret&refresh_token=synthetic-refresh&grant_type=refresh_token',
    );
    expect(deliveryUrl).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/cusmalinux.robinhoot%40gmail.com/messages/send',
    );
    expect(delivery).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer access-token',
        'Content-Type': 'application/json',
      },
    });
    const payload = (await new Response(delivery?.body).json()) as {
      raw: string;
    };
    const raw = Buffer.from(payload.raw, 'base64url').toString('utf8');
    expect(raw).toContain('From: Robinhoot <cusmalinux.robinhoot@gmail.com>');
    expect(raw).toContain('To: teacher@itp.edu.co');
    expect(raw).toContain(
      'https://robinhoot-ui.pages.dev/verify-teacher#token=test-token',
    );
  });

  it('shares an OAuth refresh across overlapping sends and reuses the token', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(oauthResponse())
      .mockImplementation(() =>
        Promise.resolve(Response.json({ id: 'message-id' })),
      );
    const adapter = createAdapter();

    await Promise.all([
      adapter.send('one@itp.edu.co', 'token-one'),
      adapter.send('two@itp.edu.co', 'token-two'),
    ]);
    await adapter.send('three@itp.edu.co', 'token-three');

    expect(
      request.mock.calls.filter(
        ([url]) => url === 'https://oauth2.googleapis.com/token',
      ),
    ).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('refreshes a 3599-second access token with one minute remaining', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(oauthResponse())
      .mockResolvedValueOnce(Response.json({ id: 'first-message' }))
      .mockResolvedValueOnce(Response.json({ id: 'cached-token-message' }))
      .mockResolvedValueOnce(oauthResponse('replacement-token'))
      .mockResolvedValueOnce(Response.json({ id: 'second-message' }));
    const adapter = createAdapter();

    await adapter.send('teacher@itp.edu.co', 'first-token');
    now.mockReturnValue(3_538_999);
    await adapter.send('teacher@itp.edu.co', 'cached-token');
    expect(request.mock.calls[2][1]?.headers).toMatchObject({
      Authorization: 'Bearer access-token',
    });

    now.mockReturnValue(3_539_000);
    await adapter.send('teacher@itp.edu.co', 'second-token');
    expect(request.mock.calls[3][0]).toBe(
      'https://oauth2.googleapis.com/token',
    );
    expect(request.mock.calls[4][1]?.headers).toMatchObject({
      Authorization: 'Bearer replacement-token',
    });
  });

  it('reports a token-exchange failure and lets the next send try again', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({ error: 'invalid_grant' }, { status: 400 }),
      )
      .mockResolvedValueOnce(oauthResponse())
      .mockResolvedValueOnce(Response.json({ id: 'message-id' }));
    const adapter = createAdapter();

    await expect(
      adapter.send('teacher@itp.edu.co', 'first-token'),
    ).rejects.toThrow('Gmail OAuth token exchange failed');
    expect(request).toHaveBeenCalledTimes(1);
    await adapter.send('teacher@itp.edu.co', 'second-token');
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('discards a rejected access token and refreshes it on the next send', async () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(oauthResponse())
      .mockResolvedValueOnce(
        Response.json({ error: 'unauthorized' }, { status: 401 }),
      )
      .mockResolvedValueOnce(oauthResponse('replacement-token'))
      .mockResolvedValueOnce(Response.json({ id: 'message-id' }));
    const adapter = createAdapter();

    await expect(
      adapter.send('teacher@itp.edu.co', 'first-token'),
    ).rejects.toThrow('Gmail rejected verification email');
    await adapter.send('teacher@itp.edu.co', 'second-token');
    expect(request.mock.calls[3][1]?.headers).toMatchObject({
      Authorization: 'Bearer replacement-token',
    });
  });
});
