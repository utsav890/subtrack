import assert from 'node:assert/strict';
import express from 'express';
import { describe, it } from 'node:test';
import { bigintSerializationMiddleware } from './bigintSerialization';

describe('bigintSerializationMiddleware', () => {
  function makeApp() {
    const app = express();
    app.use(express.json());
    app.use(bigintSerializationMiddleware);
    app.get('/test-bigint', (_req, res) => {
      res.json({
        id: 'abc-123',
        amountPaise: 5000n,
        nested: {
          payerAmount: 2500n,
          shares: [100n, 200n, 300n],
          deep: { value: 42n },
        },
        list: [{ a: 1n }, { b: 2n }],
        regularString: 'hello',
        regularNumber: 3.14,
        nullValue: null,
        undefinedValue: undefined,
        decimal: 10.5,
      });
    });
    app.get('/test-plain', (_req, res) => {
      res.json({ name: 'plain', count: 5 });
    });
    return app;
  }

  async function request(app: express.Express, path: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const server = app.listen(0, () => {
        const port = (server.address() as any).port;
        fetch(`http://127.0.0.1:${port}${path}`)
          .then(async (resp) => {
            const body = await resp.json();
            server.close();
            resolve(body);
          })
          .catch(reject);
      });
    });
  }

  it('converts top-level BigInt to Number', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.strictEqual(typeof body.amountPaise, 'number');
    assert.strictEqual(body.amountPaise, 5000);
    assert.notStrictEqual(body.amountPaise, 5000n);
  });

  it('converts nested object BigInt to Number', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.strictEqual(typeof body.nested.payerAmount, 'number');
    assert.strictEqual(body.nested.payerAmount, 2500);
  });

  it('converts BigInt values in arrays to Number', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.ok(Array.isArray(body.nested.shares));
    assert.strictEqual(body.nested.shares.length, 3);
    assert.strictEqual(typeof body.nested.shares[0], 'number');
    assert.strictEqual(body.nested.shares[0], 100);
    assert.strictEqual(body.nested.shares[1], 200);
    assert.strictEqual(body.nested.shares[2], 300);
  });

  it('converts BigInt in deeply nested objects to Number', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.strictEqual(typeof body.nested.deep.value, 'number');
    assert.strictEqual(body.nested.deep.value, 42);
  });

  it('converts BigInt in array of objects to Number', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.ok(Array.isArray(body.list));
    assert.strictEqual(typeof body.list[0].a, 'number');
    assert.strictEqual(body.list[0].a, 1);
    assert.strictEqual(typeof body.list[1].b, 'number');
    assert.strictEqual(body.list[1].b, 2);
  });

  it('leaves non-BigInt values unchanged', async () => {
    const app = makeApp();
    const body = await request(app, '/test-bigint');
    assert.strictEqual(body.id, 'abc-123');
    assert.strictEqual(body.regularString, 'hello');
    assert.strictEqual(body.regularNumber, 3.14);
    assert.strictEqual(body.decimal, 10.5);
    assert.strictEqual(body.nullValue, null);
    assert.strictEqual(body.undefinedValue, undefined);
  });

  it('passes through plain responses without BigInt unchanged', async () => {
    const app = makeApp();
    const body = await request(app, '/test-plain');
    assert.strictEqual(body.name, 'plain');
    assert.strictEqual(body.count, 5);
    assert.strictEqual(typeof body.count, 'number');
  });
});
