import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { config } from '../config/env';
import { hasUsableReceiptData, parseReceiptText } from '../services/receiptParser';

export interface ReceiptRecognizer {
  recognize(buffer: Buffer, mimeType: string): Promise<{ text: string; confidence: number }>;
}

export interface ReceiptsRouterOptions {
  recognizer?: ReceiptRecognizer;
  maxFileSizeBytes?: number;
  rateLimitWindowMs?: number;
  rateLimitMax?: number;
  allowedMimeTypes?: string[];
}

const DEFAULT_ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

function detectImageType(buffer: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12
    && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function defaultRecognize(buffer: Buffer): Promise<{ text: string; confidence: number }> {
  const tesseract = await import('tesseract.js');
  const worker = await tesseract.createWorker('eng', 1, { logger: () => {} });
  try {
    const result = await worker.recognize(buffer);
    return {
      text: result.data.text ?? '',
      confidence: typeof result.data.confidence === 'number' ? result.data.confidence : 0,
    };
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

export function createReceiptsRouter(options: ReceiptsRouterOptions = {}): Router {
  const router = Router();
  const maxFileSizeBytes = options.maxFileSizeBytes ?? config.ocrMaxFileSize;
  const allowedMimeTypes = new Set(options.allowedMimeTypes ?? DEFAULT_ALLOWED_MIME_TYPES);
  const recognizer: ReceiptRecognizer = options.recognizer ?? { recognize: (buffer) => defaultRecognize(buffer) };
  const scanRateLimitMessage = { error: 'Too many receipt scans. Please wait and try again.', code: 'OCR_RATE_LIMITED' };

  const scanLimiter = rateLimit({
    windowMs: options.rateLimitWindowMs ?? config.ocrRateLimitWindowMs,
    max: options.rateLimitMax ?? config.ocrRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.user?.id ?? req.ip ?? 'anonymous',
    message: scanRateLimitMessage,
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSizeBytes, files: 1 },
    fileFilter: (_req, file, callback) => {
      if (!allowedMimeTypes.has(file.mimetype.toLowerCase())) {
        callback(ApiError.unsupportedMediaType('Only PNG, JPEG or WebP images are supported') as any);
        return;
      }
      callback(null, true);
    },
  });

  const handleUpload = (req: Request, res: Response, next: NextFunction) => {
    upload.single('receipt')(req, res, (error: any) => {
      if (!error) return next();
      if (error instanceof ApiError) return next(error);
      if (error?.name === 'MulterError') {
        if (error.code === 'LIMIT_FILE_SIZE') {
          return next(ApiError.tooLarge(`Receipt image is too large. Maximum ${Math.round(maxFileSizeBytes / (1024 * 1024) * 100) / 100}MB allowed.`));
        }
        return next(ApiError.badRequest(`Upload error: ${error.message}`));
      }
      return next(error);
    });
  };

  // POST /receipts/scan - OCR a receipt image. Processing is in memory only;
  // the image is never saved to storage and no expense is created here.
  router.post(
    '/scan',
    authenticate,
    scanLimiter,
    handleUpload,
    asyncHandler(async (req: Request, res: Response) => {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        throw ApiError.badRequest('Receipt image is required');
      }
      if (file.size > maxFileSizeBytes) {
        throw ApiError.tooLarge(`Receipt image is too large. Maximum ${Math.round(maxFileSizeBytes / (1024 * 1024) * 100) / 100}MB allowed.`);
      }

      const detectedType = detectImageType(file.buffer);
      if (!detectedType || !allowedMimeTypes.has(detectedType)) {
        throw ApiError.unsupportedMediaType('File content is not a valid PNG, JPEG or WebP image');
      }

      let recognized: { text: string; confidence: number };
      try {
        recognized = await recognizer.recognize(file.buffer, detectedType);
      } catch (error) {
        console.error('Receipt OCR failed:', error);
        throw new ApiError('Could not scan this receipt. Try a clearer photo or enter the details manually.', 502, 'OCR_FAILED');
      }

      const parsed = parseReceiptText(recognized.text, recognized.confidence);
      if (!hasUsableReceiptData(parsed)) {
        throw new ApiError(
          'Could not read this receipt. Try a clearer photo or enter the details manually.',
          422,
          'OCR_UNREADABLE',
          { warnings: parsed.warnings },
        );
      }

      res.json({
        receipt: parsed,
        meta: {
          mimeType: detectedType,
          fileSize: file.size,
          ocrConfidence: Math.round(recognized.confidence * 100) / 100,
        },
      });
    }),
  );

  return router;
}

export default createReceiptsRouter();
