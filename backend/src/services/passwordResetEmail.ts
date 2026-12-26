import { config } from '../config/env';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

export class PasswordResetEmailError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'PasswordResetEmailError';
  }
}

export function assertPasswordResetEmailConfigured(): void {
  if (!config.resendApiKey) {
    throw new PasswordResetEmailError(
      'RESEND_API_KEY is not configured',
      'RESEND_API_KEY_MISSING'
    );
  }
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  assertPasswordResetEmailConfigured();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to,
        subject: 'Reset your SubTrack password',
        text: `Use this one-time link to reset your SubTrack password. It expires in one hour:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        html: `<p>Use this one-time link to reset your SubTrack password. It expires in one hour:</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      }),
      signal: controller.signal,
    });

    await response.text();
    if (!response.ok) {
      throw new PasswordResetEmailError(
        `Resend rejected the email request with HTTP ${response.status}`,
        'RESEND_HTTP_ERROR',
        response.status
      );
    }
  } catch (error) {
    if (error instanceof PasswordResetEmailError) throw error;
    if (controller.signal.aborted) {
      throw new PasswordResetEmailError(
        `Resend request timed out after ${RESEND_TIMEOUT_MS / 1000} seconds`,
        'RESEND_TIMEOUT'
      );
    }
    throw new PasswordResetEmailError('Resend request failed', 'RESEND_REQUEST_FAILED');
  } finally {
    clearTimeout(timeout);
  }
}
