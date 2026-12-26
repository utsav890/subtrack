import { Request, Response, NextFunction } from 'express';
import { z, ZodError } from 'zod';
import { ApiError } from '../utils/errors';

function toCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

function keysToCamelCase(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(keysToCamelCase);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const camelKey = toCamelCase(key);
    result[camelKey] = keysToCamelCase(value);
  }
  return result;
}

function preprocessSnakeCase<T>(schema: z.ZodType<T>) {
  return schema.transform((data) => keysToCamelCase(data as Record<string, unknown>)) as z.ZodType<T>;
}

export function validate(schema: z.ZodType) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      // Convert snake_case to camelCase for body, query, params
      const transformedBody = keysToCamelCase(req.body);
      const transformedQuery = keysToCamelCase(req.query);
      const transformedParams = keysToCamelCase(req.params);

      const parsed = schema.parse({
        body: transformedBody,
        query: transformedQuery,
        params: transformedParams,
      }) as Partial<Pick<Request, 'body' | 'query' | 'params'>>;
      if (parsed.body !== undefined) req.body = parsed.body;
      if (parsed.query !== undefined) req.query = parsed.query;
      if (parsed.params !== undefined) req.params = parsed.params;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
        return next(new ApiError(`Validation failed: ${messages}`, 400));
      }
      next(error);
    }
  };
}