import { Inject, Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { TEACHER_REGISTRATION_POLICY } from '../../../application/ports/out/teacher-verification.port';
import type {
  TeacherRegistrationPolicy,
  TeacherVerificationMailPort,
} from '../../../application/ports/out/teacher-verification.port';

const sender = 'cusmalinux.robinhoot@gmail.com';

@Injectable()
export class GmailTeacherVerificationAdapter implements TeacherVerificationMailPort {
  private readonly transport?: ReturnType<typeof createTransport>;

  constructor(
    @Inject(TEACHER_REGISTRATION_POLICY)
    private readonly policy: TeacherRegistrationPolicy,
  ) {
    if (policy.mode === 'verification') {
      this.transport = createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: sender, pass: policy.smtpAppPassword },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    }
  }

  async send(email: string, token: string): Promise<void> {
    if (!this.transport || this.policy.mode !== 'verification') {
      throw new Error('Teacher verification mail is disabled');
    }
    const link = new URL(this.policy.uiUrl);
    link.hash = new URLSearchParams({ token }).toString();
    await this.transport.sendMail({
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
    });
  }
}
