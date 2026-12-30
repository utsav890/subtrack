import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import { createReceiptsRouter, type ReceiptRecognizer } from './receipts';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

afterEach(() => {
  while (restorers.length > 0) restorers.pop()?.();
});

const user = {
  id: 'user-1',
  email: 'user@example.com',
  name: 'Test User',
  role: 'MEMBER',
  avatarUrl: null,
  emailVerified: true,
  tokenVersion: 0,
  themePreference: 'LIGHT',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const token = jwt.sign(
  { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
  config.jwtSecret,
  { expiresIn: '5m' },
);

// Minimal PNG signature followed by arbitrary bytes; enough for magic-byte validation.
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

async function withServer(
  recognizer: ReceiptRecognizer,
  run: (port: number) => Promise<void>,
  options: { maxFileSizeBytes?: number } = {},
) {
  replaceMethod(prisma.user, 'findUnique', async () => user);
  const app = express();
  app.use('/receipts', createReceiptsRouter({
    recognizer,
    maxFileSizeBytes: options.maxFileSizeBytes ?? 1024 * 1024,
    rateLimitMax: 1000,
  }));
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
  try {
    await run(address.port);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function formFor(bytes: Uint8Array, type: string, name = 'receipt.png') {
  const form = new FormData();
  form.set('receipt', new Blob([bytes], { type }), name);
  return form;
}

describe('receipt OCR route', () => {
  it('scans a valid PNG receipt and returns editable parsed data without saving anything', async () => {
    let expenseCreates = 0;
    replaceMethod(prisma.expense, 'create', async () => {
      expenseCreates += 1;
      return {};
    });
    const recognizer: ReceiptRecognizer = {
      recognize: async () => ({
        text: 'Corner Cafe\n25/12/2026\n1 x Pizza 400.00\nTotal 400.00',
        confidence: 91,
      }),
    };
    await withServer(recognizer, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(PNG_BYTES, 'image/png'),
      });
      assert.equal(response.status, 200);
      const body = await response.json() as any;
      assert.equal(body.receipt.merchant, 'Corner Cafe');
      assert.equal(body.receipt.date, '2026-12-25');
      assert.equal(body.receipt.total, 400);
      assert.equal(body.receipt.items.length, 1);
      assert.equal(body.meta.mimeType, 'image/png');
      assert.equal(expenseCreates, 0);
    });
  });

  it('returns the same result for duplicate scans and never creates an expense', async () => {
    let scanCount = 0;
    const recognizer: ReceiptRecognizer = {
      recognize: async () => {
        scanCount += 1;
        return { text: 'Cafe\n1 x Tea 50.00\nTotal 50.00', confidence: 80 };
      },
    };
    await withServer(recognizer, async (port) => {
      const scan = () => fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(PNG_BYTES, 'image/png'),
      });
      const first = await scan();
      const second = await scan();
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      const firstBody = await first.json() as any;
      const secondBody = await second.json() as any;
      assert.deepEqual(firstBody.receipt, secondBody.receipt);
      assert.equal(scanCount, 2);
    });
  });

  it('rejects unsupported MIME types and spoofed file content', async () => {
    const recognizer: ReceiptRecognizer = { recognize: async () => ({ text: 'Total 10', confidence: 90 }) };
    await withServer(recognizer, async (port) => {
      const textResponse = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(new Uint8Array(Buffer.from('hello')), 'text/plain', 'receipt.txt'),
      });
      assert.equal(textResponse.status, 415);

      const fakePngResponse = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(new Uint8Array(Buffer.from('this is not an image')), 'image/png', 'fake.png'),
      });
      assert.equal(fakePngResponse.status, 415);
    });
  });

  it('rejects oversized images', async () => {
    const recognizer: ReceiptRecognizer = { recognize: async () => ({ text: 'Total 10', confidence: 90 }) };
    await withServer(recognizer, async (port) => {
      const big = new Uint8Array(600);
      big.set(PNG_BYTES);
      const response = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(big, 'image/png'),
      });
      assert.equal(response.status, 413);
    }, { maxFileSizeBytes: 512 });
  });

  it('handles unreadable receipts and OCR failures', async () => {
    const blankRecognizer: ReceiptRecognizer = { recognize: async () => ({ text: '   ', confidence: 5 }) };
    await withServer(blankRecognizer, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(PNG_BYTES, 'image/png'),
      });
      assert.equal(response.status, 422);
      const body = await response.json() as any;
      assert.equal(body.code, 'OCR_UNREADABLE');
    });

    const failingRecognizer: ReceiptRecognizer = {
      recognize: async () => { throw new Error('worker crashed'); },
    };
    await withServer(failingRecognizer, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formFor(PNG_BYTES, 'image/png'),
      });
      assert.equal(response.status, 502);
      const body = await response.json() as any;
      assert.equal(body.code, 'OCR_FAILED');
    });
  });

  it('requires authentication', async () => {
    const recognizer: ReceiptRecognizer = { recognize: async () => ({ text: 'Total 10', confidence: 90 }) };
    await withServer(recognizer, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/receipts/scan`, {
        method: 'POST',
        body: formFor(PNG_BYTES, 'image/png'),
      });
      assert.equal(response.status, 401);
    });
  });
});
