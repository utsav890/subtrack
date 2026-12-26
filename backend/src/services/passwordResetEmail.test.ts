import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { config } from '../config/env';
import {
  assertPasswordResetEmailConfigured,
  PasswordResetEmailError,
  sendPasswordResetEmail,
} from './passwordResetEmail';

const originalApiKey = config.resendApiKey;
const originalEmailFrom = config.emailFrom;
const originalFetch = globalThis.fetch;

afterEach(() => {
  config.resendApiKey = originalApiKey;
  config.emailFrom = originalEmailFrom;
  globalThis.fetch = originalFetch;
});

describe('password reset email delivery', () => {
  it('reports a missing Resend API key without making a network request', () => {
    config.resendApiKey = undefined;

    assert.throws(assertPasswordResetEmailConfigured, {
      code: 'RESEND_API_KEY_MISSING',
    });
  });

  it('sends the reset email through the Resend API with a timeout signal', async () => {
    config.resendApiKey = 'test-resend-api-key';
    config.emailFrom = 'onboarding@resend.dev';
    let requestUrl = '';
    let requestInit: RequestInit | undefined;
    globalThis.fetch = async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response('{"id":"email-id"}', { status: 200 });
    };

    await sendPasswordResetEmail('member@example.com', 'https://subtrack.test/reset#token');

    assert.equal(requestUrl, 'https://api.resend.com/emails');
    assert.equal(new Headers(requestInit?.headers).get('authorization'), 'Bearer test-resend-api-key');
    assert.ok(requestInit?.signal instanceof AbortSignal);
    const body = JSON.parse(String(requestInit?.body));
    assert.equal(body.from, 'onboarding@resend.dev');
    assert.equal(body.to, 'member@example.com');
    assert.match(body.text, /https:\/\/subtrack\.test\/reset#token/);
  });

  it('surfaces Resend HTTP failures with status metadata', async () => {
    config.resendApiKey = 'test-resend-api-key';
    globalThis.fetch = async () => new Response('provider error', { status: 429 });

    await assert.rejects(
      sendPasswordResetEmail('member@example.com', 'https://subtrack.test/reset#token'),
      (error: unknown) => {
        assert.ok(error instanceof PasswordResetEmailError);
        assert.equal(error.code, 'RESEND_HTTP_ERROR');
        assert.equal(error.status, 429);
        return true;
      }
    );
  });

  it('aborts a stalled Resend request after ten seconds', async () => {
    config.resendApiKey = 'test-resend-api-key';
    globalThis.fetch = async (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });

    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const request = sendPasswordResetEmail(
        'member@example.com',
        'https://subtrack.test/reset#token'
      );
      mock.timers.tick(10_000);
      await assert.rejects(request, { code: 'RESEND_TIMEOUT' });
    } finally {
      mock.timers.reset();
    }
  });
});
