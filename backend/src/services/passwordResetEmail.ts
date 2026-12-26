import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config/env';

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  if (!config.smtpHost || !config.smtpUser || !config.smtpPass) {
    throw new Error('SMTP is not configured');
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPass,
      },
    });
  }

  return transporter;
}

export async function verifyPasswordResetEmailTransport(): Promise<void> {
  await getTransporter().verify();
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  await getTransporter().sendMail({
    from: config.emailFrom,
    to,
    subject: 'Reset your SubTrack password',
    text: `Use this one-time link to reset your SubTrack password. It expires in one hour:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>Use this one-time link to reset your SubTrack password. It expires in one hour:</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
  });
}
