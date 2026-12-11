import { Inject, Injectable } from '@nestjs/common';
import MailComposer from 'nodemailer/lib/mail-composer';
import { TEACHER_REGISTRATION_POLICY } from '../../../application/ports/out/teacher-verification.port';
import type {
  GmailOAuthCredentials,
  TeacherRegistrationPolicy,
  TeacherVerificationMailPort,
} from '../../../application/ports/out/teacher-verification.port';

const sender = 'cusmalinux.robinhoot@gmail.com';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const sendUrl = `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(sender)}/messages/send`;
const requestTimeoutMs = 10_000;
const refreshMarginMs = 60_000;

function composeMessage(email: string, token: string, uiUrl: string) {
  const link = new URL(uiUrl);
  link.hash = new URLSearchParams({ token }).toString();
  return new MailComposer({
    from: { name: 'Robinhoot', address: sender },
    to: { name: '', address: email },
    subject: 'Verifica tu correo institucional de Robinhoot',
    text: [
      'Abre este enlace en el navegador donde solicitaste el registro:',
      link.href,
      '',
      'El enlace vence en 30 minutos.',
      'Si no solicitaste el registro, puedes ignorar este mensaje.',
    ].join('\n'),
  })
    .compile()
    .build();
}

@Injectable()
export class GmailTeacherVerificationAdapter implements TeacherVerificationMailPort {
  private accessToken?: { value: string; expiresAt: number };
  private refreshInFlight?: Promise<string>;

  constructor(
    @Inject(TEACHER_REGISTRATION_POLICY)
    private readonly policy: TeacherRegistrationPolicy,
  ) {}

  async send(email: string, token: string): Promise<void> {
    if (this.policy.mode !== 'verification') {
      throw new Error('Teacher verification mail is disabled');
    }
    const authorization = await this.getAccessToken(this.policy.gmail);
    const message = await composeMessage(email, token, this.policy.uiUrl);
    const response = await fetch(sendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authorization}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: message.toString('base64url') }),
      redirect: 'error',
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    await response.body?.cancel();
    if (response.status === 401 && this.accessToken?.value === authorization) {
      this.accessToken = undefined;
    }
    if (!response.ok) throw new Error('Gmail rejected verification email');
  }

  private getAccessToken(gmail: GmailOAuthCredentials): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now()) {
      return Promise.resolve(this.accessToken.value);
    }
    this.refreshInFlight ??= this.refreshAccessToken(gmail).finally(() => {
      this.refreshInFlight = undefined;
    });
    return this.refreshInFlight;
  }

  private async refreshAccessToken(
    gmail: GmailOAuthCredentials,
  ): Promise<string> {
    const response = await fetch(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: gmail.clientId,
        client_secret: gmail.clientSecret,
        refresh_token: gmail.refreshToken,
        grant_type: 'refresh_token',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Gmail OAuth token exchange failed');
    }

    const data = (await response.json()) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (
      typeof data.access_token !== 'string' ||
      typeof data.expires_in !== 'number'
    ) {
      throw new Error('Gmail OAuth response is invalid');
    }
    this.accessToken = {
      value: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1_000 - refreshMarginMs,
    };
    return data.access_token;
  }
}
