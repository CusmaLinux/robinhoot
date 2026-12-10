import { createTransport } from 'nodemailer';
import { GmailTeacherVerificationAdapter } from './gmail-teacher-verification.adapter';

const sendMail = jest.fn().mockResolvedValue(undefined);
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail })),
}));

describe('GmailTeacherVerificationAdapter', () => {
  it('uses the dedicated sender and sends the token in the UI URL fragment', async () => {
    const adapter = new GmailTeacherVerificationAdapter({
      mode: 'verification',
      uiUrl: 'https://ui.example/verify-teacher',
      allowedEmails: new Set(['teacher@example.edu.co']),
      smtpAppPassword: 'synthetic-app-password',
    });
    const transport = jest.mocked(createTransport);
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: 'cusmalinux.robinhoot@gmail.com',
          pass: 'synthetic-app-password',
        },
      }),
    );
    await adapter.send('teacher@example.edu.co', 'test-token');
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: 'Robinhoot', address: 'cusmalinux.robinhoot@gmail.com' },
        to: { name: '', address: 'teacher@example.edu.co' },
        text: expect.stringContaining(
          'https://ui.example/verify-teacher#token=test-token',
        ) as string,
      }),
    );
  });
});
