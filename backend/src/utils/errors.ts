export class ApiError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 500,
    public code?: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static badRequest(message: string, details?: unknown) {
    return new ApiError(message, 400, 'BAD_REQUEST', details);
  }

  static unauthorized(message: string = 'Unauthorized') {
    return new ApiError(message, 401, 'UNAUTHORIZED');
  }

  static forbidden(message: string = 'Forbidden') {
    return new ApiError(message, 403, 'FORBIDDEN');
  }

  static notFound(message: string = 'Resource not found') {
    return new ApiError(message, 404, 'NOT_FOUND');
  }

  static conflict(message: string = 'Conflict') {
    return new ApiError(message, 409, 'CONFLICT');
  }

  static tooLarge(message: string = 'File too large') {
    return new ApiError(message, 413, 'PAYLOAD_TOO_LARGE');
  }

  static unsupportedMediaType(message: string = 'Unsupported file type') {
    return new ApiError(message, 415, 'UNSUPPORTED_MEDIA_TYPE');
  }

  static internal(message: string = 'Internal server error') {
    return new ApiError(message, 500, 'INTERNAL_ERROR');
  }
}

export function errorHandler(err: Error, _req: any, res: any, _next: any) {
  // Expected operational 4xx errors (ApiError) are logged concisely without
  // stack traces so they don't spam production trackers as red server errors.
  // Unexpected errors (5xx, non-ApiError) still get full stack traces.
  if (err instanceof ApiError && err.statusCode >= 400 && err.statusCode < 500) {
    console.error(`API ${err.statusCode}: ${err.message}`);
  } else {
    console.error('Error:', err);
  }

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }

  if (err instanceof SyntaxError && 'status' in err && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  if (err.name === 'MulterError') {
    if ((err as any).code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large. Maximum 5MB allowed.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  if (err.name === 'PrismaClientKnownRequestError') {
    const prismaErr = err as any;
    if (prismaErr.code === 'P2002') {
      return res.status(409).json({ error: 'A record with this value already exists' });
    }
    if (prismaErr.code === 'P2003') {
      return res.status(400).json({ error: 'Referenced record does not exist' });
    }
  }

  return res.status(500).json({ error: 'Internal server error' });
}

export function asyncHandler(fn: (req: any, res: any, next: any) => Promise<any>) {
  return (req: any, res: any, next: any) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}