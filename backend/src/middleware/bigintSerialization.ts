import { NextFunction, Request, Response } from 'express';

/**
 * Express middleware that wraps `res.json()` to automatically convert
 * JavaScript `BigInt` values to `Number` before serialization.
 *
 * PostgreSQL `bigint` columns (mapped to Prisma `BigInt`) are returned
 * as JS `BigInt` values, which `JSON.stringify()` cannot serialize,
 * causing `TypeError: Do not know how to serialize a BigInt`.
 *
 * This middleware intercepts every `res.json()` call and recursively
 * walks the response body, replacing any `BigInt` with `Number`.
 *
 * Register this middleware once, before all API routes, so every route
 * is protected without per-route conversion logic.
 */
export function bigintSerializationMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const originalJson = res.json.bind(res);

  res.json = function (data: unknown): Response {
    return originalJson(convertBigIntToNumber(data));
  } as Response['json'];

  next();
}

/**
 * Recursively convert BigInt values to Number.
 * Primitives pass through unchanged; arrays and plain objects are walked.
 */
function convertBigIntToNumber(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value;
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') return value;
  if (Array.isArray(value)) return value.map(convertBigIntToNumber);
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      result[key] = convertBigIntToNumber(val);
    }
    return result;
  }
  return value;
}
