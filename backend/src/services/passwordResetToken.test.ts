import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  isPasswordResetTokenActive,
} from './passwordResetToken';

describe('password reset tokens', () => {
  it('creates a unique URL-safe token and stores only its SHA-256 hash', () => {
    const first = createPasswordResetToken();
    const second = createPasswordResetToken();

    assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(first.token, first.tokenHash);
    assert.equal(first.tokenHash, hashPasswordResetToken(first.token));
    assert.notEqual(first.token, second.token);
    assert.notEqual(first.tokenHash, second.tokenHash);
  });

  it('rejects expired and already-used tokens', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');

    assert.equal(
      isPasswordResetTokenActive({ expiresAt: new Date(now.getTime() + 1), usedAt: null }, now),
      true
    );
    assert.equal(
      isPasswordResetTokenActive({ expiresAt: now, usedAt: null }, now),
      false
    );
    assert.equal(
      isPasswordResetTokenActive({
        expiresAt: new Date(now.getTime() + 1),
        usedAt: new Date(now.getTime()),
      }, now),
      false
    );
  });
});
