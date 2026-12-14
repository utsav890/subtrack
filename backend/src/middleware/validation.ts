import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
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

function preprocessSnakeCase<T>(schema: ZodSchema<T>) {
  return schema.transform((data) => keysToCamelCase(data as Record<string, unknown>)) as ZodSchema<T>;
}

export function validate(schema: ZodSchema) {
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
      });
      req.body = parsed.body;
      req.query = parsed.query;
      req.params = parsed.params;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
        return next(new ApiError(`Validation failed: ${messages}`, 400));
      }
      next(error);
    }
  };
}