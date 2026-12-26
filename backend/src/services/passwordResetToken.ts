import { createHash, randomBytes } from 'node:crypto';

export interface PasswordResetTokenState {
  expiresAt: Date;
  usedAt: Date | null;
}

export function createPasswordResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashPasswordResetToken(token) };
}

export function hashPasswordResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isPasswordResetTokenActive(
  token: PasswordResetTokenState,
  now: Date = new Date()
): boolean {
  return token.usedAt === null && token.expiresAt > now;
}
