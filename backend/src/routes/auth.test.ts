import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { describe, it, afterEach } from 'node:test';
import cookieParser from 'cookie-parser';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import authRouter from './auth';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

function restoreMethods() {
  while (restorers.length > 0) restorers.pop()?.();
}

afterEach(restoreMethods);

async function startApp(router: any) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/auth', router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    }),
  };
}

function validToken(user: { id: string; email: string; role: string }) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
    config.jwtSecret,
    { expiresIn: '7d' },
  );
}

describe('auth /refresh logging and 401 handling', () => {
  it('refresh without a cookie returns 401 without logging a stack trace', async () => {
    const errorCalls: string[] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => { errorCalls.push(String(args[0])); };

    try {
      replaceMethod(prisma.user, 'findUnique', async () => null);

      const { baseUrl, close } = await startApp(authRouter);
      try {
        const response = await fetch(`${baseUrl}/auth/refresh`, { method: 'POST' });
        const body = await response.json() as { error?: string; code?: string };
        assert.equal(response.status, 401);
        assert.equal(body.code, 'UNAUTHORIZED');
        assert.equal(body.error, 'Invalid or expired token');
      } finally {
        await close();
      }
    } finally {
      console.error = orig;
    }

    // Expected 401s should log concisely, never a full stack trace.
    const logged = errorCalls.join(' ');
    assert.ok(logged.includes('Refresh rejected'), `Expected concise 'Refresh rejected' log, got: ${logged}`);
    assert.ok(!logged.includes('Error:'), `Expected no full stack trace, got: ${logged}`);
    assert.ok(!logged.includes('at '), `Expected no stack trace frames, got: ${logged}`);
  });

  it('refresh with an invalid token returns 401 without logging a stack trace', async () => {
    const errorCalls: string[] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => { errorCalls.push(String(args[0])); };

    try {
      const { baseUrl, close } = await startApp(authRouter);
      try {
        const response = await fetch(`${baseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: 'access_token=invalid.token.here' },
        });
        const body = await response.json() as { error?: string; code?: string };
        assert.equal(response.status, 401);
        assert.equal(body.code, 'UNAUTHORIZED');
      } finally {
        await close();
      }
    } finally {
      console.error = orig;
    }

    const logged = errorCalls.join(' ');
    assert.ok(logged.includes('Refresh rejected'), `Expected concise 'Refresh rejected' log, got: ${logged}`);
    assert.ok(!logged.includes('Error:'), `Expected no full stack trace, got: ${logged}`);
  });

  it('refresh with an expired token returns 401 without logging a stack trace', async () => {
    const errorCalls: string[] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => { errorCalls.push(String(args[0])); };

    try {
      const expiredToken = jwt.sign(
        { userId: 'user-1', email: 'a@b.com', role: 'MEMBER', tokenVersion: 0 },
        config.jwtSecret,
        { expiresIn: '-1s' },
      );

      const { baseUrl, close } = await startApp(authRouter);
      try {
        const response = await fetch(`${baseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { Cookie: `access_token=${expiredToken}` },
        });
        const body = await response.json() as { error?: string; code?: string };
        assert.equal(response.status, 401);
        assert.equal(body.code, 'UNAUTHORIZED');
      } finally {
        await close();
      }
    } finally {
      console.error = orig;
    }

    const logged = errorCalls.join(' ');
    assert.ok(logged.includes('Refresh rejected'), `Expected concise 'Refresh rejected' log, got: ${logged}`);
    assert.ok(!logged.includes('Error:'), `Expected no full stack trace, got: ${logged}`);
  });

  it('refresh with valid token returns 200 and sets a new cookie', async () => {
    const user = { id: 'user-1', email: 'a@b.com', role: 'MEMBER', tokenVersion: 0 };
    const token = validToken(user);

    replaceMethod(prisma.user, 'findUnique', async () => ({ ...user, name: 'Test User', avatarUrl: null, themePreference: 'LIGHT', createdAt: new Date() }));

    const { baseUrl, close } = await startApp(authRouter);
    try {
      const response = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { Cookie: `access_token=${token}` },
      });
      const body = await response.json() as { user?: any; error?: string };
      assert.equal(response.status, 200);
      assert.ok(body.user);
      assert.ok(response.headers.get('set-cookie')?.includes('access_token='));
    } finally {
      await close();
    }
  });

  it('unexpected errors still log a full stack trace via errorHandler', async () => {
    const errorCalls: string[] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => { errorCalls.push(String(args[0])); };

    try {
      const mockRes = {
        status: () => mockRes,
        json: () => mockRes,
      };
      errorHandler(new Error('database exploded'), {} as any, mockRes as any, () => {});
    } finally {
      console.error = orig;
    }

    const logged = errorCalls.join(' ');
    assert.ok(logged.includes('Error:'), `Expected full stack trace for unexpected error, got: ${logged}`);
  });
});
